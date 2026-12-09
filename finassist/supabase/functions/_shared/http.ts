import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const allowed = Deno.env.get('ALLOWED_ORIGIN') ?? ''
export const corsHeaders = (req: Request) => {
  const origin = req.headers.get('Origin') ?? ''
  const ok = allowed && origin === allowed
  return {
    'Access-Control-Allow-Origin': ok ? origin : (allowed || 'null'),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin',
  }
}
export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } })

/** Client agissant AVEC les droits de l'utilisateur (la RLS s'applique) — jamais la clé service pour lire des données métier. */
export async function userClient(req: Request): Promise<{ db: SupabaseClient; userId: string } | null> {
  const auth = req.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return null
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data, error } = await db.auth.getUser()
  if (error || !data.user) return null
  return { db, userId: data.user.id }
}

export async function rateLimited(db: SupabaseClient, bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await db.rpc('consume_rate_limit', { p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds })
  return error ? true : data === false
}
