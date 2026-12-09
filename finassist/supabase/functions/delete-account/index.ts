// RGPD — droit à l'effacement : supprime fichiers (Storage), données (cascade SQL) puis le compte d'authentification.
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { corsHeaders, json, rateLimited, userClient } from '../_shared/http.ts'

const Body = z.object({ confirm: z.literal('SUPPRIMER') })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405)
  const ctx = await userClient(req)
  if (!ctx) return json(req, { error: 'unauthorized' }, 401)
  if (!Body.safeParse(await req.json().catch(() => null)).success) return json(req, { error: 'confirmation_required' }, 400)
  if (await rateLimited(ctx.db, 'delete-account', 3, 3600)) return json(req, { error: 'rate_limited' }, 429)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // Espaces dont l'utilisateur est le seul propriétaire : ils sont supprimés avec lui.
  const { data: owned } = await ctx.db.from('workspace_members').select('workspace_id').eq('user_id', ctx.userId).eq('role', 'owner')
  for (const { workspace_id } of owned ?? []) {
    const { count } = await admin.from('workspace_members').select('*', { count: 'exact', head: true }).eq('workspace_id', workspace_id).eq('role', 'owner')
    if ((count ?? 0) > 1) continue
    const paths: string[] = []
    const walk = async (prefix: string) => {
      const { data } = await admin.storage.from('documents').list(prefix, { limit: 1000 })
      for (const f of data ?? []) (f.id ? paths.push(`${prefix}/${f.name}`) : await walk(`${prefix}/${f.name}`))
    }
    await walk(workspace_id)
    for (let i = 0; i < paths.length; i += 100) await admin.storage.from('documents').remove(paths.slice(i, i + 100))
    await admin.from('workspaces').delete().eq('id', workspace_id)
  }
  const { error } = await admin.auth.admin.deleteUser(ctx.userId)
  if (error) return json(req, { error: 'delete_failed' }, 500)
  return json(req, { ok: true })
})
