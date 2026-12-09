// Extraction IA d'un document (facture, ticket) → JSON validé. Clé OpenAI UNIQUEMENT ici (secret serveur).
// Flux : navigateur → upload Storage (bucket privé) → invoke('extract-document', { documentId }) → cette fonction.
import { z } from 'zod'
import { corsHeaders, json, rateLimited, userClient } from '../_shared/http.ts'
import { AiExtractionSchema, EXTRACTION_SYSTEM_PROMPT, checkExtraction, parseAiOutput } from '../_shared/domain/extraction.ts'

const MAX_BYTES = 10 * 1024 * 1024
const Body = z.object({ documentId: z.string().uuid() })

function magicOk(mime: string, b: Uint8Array): boolean {
  if (mime === 'application/pdf') return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
  if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  if (mime === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
  if (mime === 'image/webp') return b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45
  return false
}
const b64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }

function jsonSchema() {
  const s = z.toJSONSchema(AiExtractionSchema) as Record<string, unknown>
  const strip = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(strip)
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).filter(([k]) => !['$schema', 'minimum', 'maximum'].includes(k)).map(([k, v]) => [k, strip(v)]))
    return o
  }
  return strip(s)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405)
  const ctx = await userClient(req)
  if (!ctx) return json(req, { error: 'unauthorized' }, 401)
  const { db } = ctx
  if (await rateLimited(db, 'extract', 60, 3600)) return json(req, { error: 'rate_limited' }, 429)

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json(req, { error: 'bad_request' }, 400)
  const { documentId } = parsed.data

  // La RLS garantit que le document appartient à un espace de l'utilisateur (et qu'il peut y écrire).
  const { data: doc, error } = await db.from('documents').select('id, workspace_id, name, mime_type, size, storage_path').eq('id', documentId).single()
  if (error || !doc?.storage_path) return json(req, { error: 'not_found' }, 404)
  if (doc.size > MAX_BYTES) return json(req, { error: 'too_large' }, 413)

  const fail = async (message: string) => {
    await db.from('documents').update({ status: 'error', error_message: message }).eq('id', documentId)
    return json(req, { status: 'error', message })
  }
  await db.from('documents').update({ status: 'analyzing', error_message: null }).eq('id', documentId)

  const file = await db.storage.from('documents').download(doc.storage_path)
  if (file.error || !file.data) return fail('Fichier introuvable dans le stockage.')
  const bytes = new Uint8Array(await file.data.arrayBuffer())
  if (bytes.length > MAX_BYTES || !magicOk(doc.mime_type, bytes)) return fail('Fichier invalide ou corrompu.')

  const key = Deno.env.get('OPENAI_API_KEY')
  if (!key) return fail('Analyse IA non configurée (OPENAI_API_KEY manquante côté serveur). Saisissez les informations manuellement.')
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini'

  // Minimisation : seul le fichier est envoyé (ni nom d'utilisateur, ni espace, ni autres données). store:false = pas de conservation côté API.
  const filePart = doc.mime_type === 'application/pdf'
    ? { type: 'input_file', filename: 'document.pdf', file_data: `data:application/pdf;base64,${b64(bytes)}` }
    : { type: 'input_image', image_url: `data:${doc.mime_type};base64,${b64(bytes)}` }
  let res: Response
  try {
    res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        model, store: false,
        input: [
          { role: 'system', content: [{ type: 'input_text', text: EXTRACTION_SYSTEM_PROMPT }] },
          { role: 'user', content: [{ type: 'input_text', text: 'Extrais les informations de ce document.' }, filePart] },
        ],
        text: { format: { type: 'json_schema', name: 'document_extraction', strict: true, schema: jsonSchema() } },
      }),
    })
  } catch { return fail('Le service d\'analyse n\'a pas répondu. Réessayez.') }
  if (!res.ok) { console.error('openai_error', res.status); return fail('Le service d\'analyse a refusé la demande. Réessayez plus tard.') }

  const payload = await res.json()
  const text: string | undefined = payload.output?.flatMap((o: any) => o.content ?? []).find((c: any) => c.type === 'output_text')?.text
  const result = text ? parseAiOutput(text) : ({ ok: false, error: 'empty' } as const)
  if (!result.ok) return fail('Lecture impossible : le document est peut-être illisible. Reprenez la photo ou saisissez les informations.')

  const check = checkExtraction(result.extraction)
  const status = check.needsReview ? 'needs_review' : 'analyzed'
  await db.from('document_extractions').upsert({ workspace_id: doc.workspace_id, document_id: documentId, data: result.extraction, confidence: result.extraction.confidence, model }, { onConflict: 'document_id' })
  await db.from('documents').update({ status, error_message: null }).eq('id', documentId)
  return json(req, { status, issues: check.issues })
})
