// Teste les VRAIES migrations SQL sur un Postgres (PGlite) : RLS, rôles, audit, RPC, limitation de débit.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
const ACC = '33333333-3333-3333-3333-333333333333'
const COLLAB = '44444444-4444-4444-4444-444444444444'
let db: PGlite
let wsA = ''; let wsB = ''

/** Exécute `fn` comme un utilisateur authentifié (équivalent d'un JWT PostgREST). */
async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`)
  try { return await fn() } finally { await db.exec('reset role;') }
}
const q = async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows as Record<string, unknown>[]

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    grant usage on schema auth, storage to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated; grant select on storage.buckets to authenticated;
    grant usage on schema public to anon, authenticated;
  `)
  await db.exec(sql('0001_schema.sql'))
  await db.exec(sql('0002_security.sql'))
  await db.exec(sql('0003_storage.sql'))
  await db.exec(sql('0004_seed_tax_rules.sql'))
  await db.exec(sql('0005_beta_signups.sql'))
  for (const [id, email] of [[A, 'a@test'], [B, 'b@test'], [ACC, 'acc@test'], [COLLAB, 'col@test']]) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  wsA = await as(A, async () => (await q("select public.create_workspace('Espace A') as id"))[0].id as string)
  wsB = await as(B, async () => (await q("select public.create_workspace('Espace B') as id"))[0].id as string)
  await as(A, async () => {
    await q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'accountant'), ($1, $3, 'collaborator')", [wsA, ACC, COLLAB])
    await q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-01', 'SECRET A', -1234, 'expense', 'bank', 'k1')", [wsA])
  })
  await as(B, async () => {
    await q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-01', 'SECRET B', -999, 'expense', 'bank', 'k1')", [wsB])
  })
}, 60000)

describe('Isolation des espaces (RLS sur Postgres réel)', () => {
  it('un utilisateur ne voit que les données de son espace', async () => {
    const rowsA = await as(A, () => q('select label from transactions'))
    expect(rowsA.map((r) => r.label)).toEqual(['SECRET A'])
    const rowsB = await as(B, () => q('select label from transactions'))
    expect(rowsB.map((r) => r.label)).toEqual(['SECRET B'])
    expect(await as(B, () => q('select id from workspaces'))).toHaveLength(1)
  })

  it('il ne peut ni lire, ni modifier, ni supprimer, ni insérer dans l\'espace d\'un autre', async () => {
    expect(await as(B, () => q('select * from transactions where workspace_id = $1', [wsA]))).toHaveLength(0)
    await as(B, async () => {
      expect(await q("update transactions set label = 'HACK' where workspace_id = $1 returning id", [wsA])).toHaveLength(0)
      expect(await q('delete from transactions where workspace_id = $1 returning id', [wsA])).toHaveLength(0)
      await expect(q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-01', 'INJECT', 1, 'sale', 'bank', 'zz')", [wsA])).rejects.toThrow(/row-level security/)
    })
    expect((await as(A, () => q('select label from transactions')))[0].label).toBe('SECRET A')
  })

  it('un anonyme n\'a accès à rien', async () => {
    await expect(as(null, () => q('select * from transactions'))).rejects.toThrow(/permission denied/)
  })

  it('on ne peut pas se donner accès à un espace en s\'ajoutant comme membre', async () => {
    await expect(as(B, () => q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [wsA, B]))).rejects.toThrow(/row-level security/)
    await expect(as(B, () => q("insert into workspaces (name, created_by) values ('x', $1)", [B]))).rejects.toThrow(/permission denied/)
  })

  it('RPC : export et suppression réservés au propriétaire', async () => {
    await expect(as(B, () => q('select public.export_workspace_data($1)', [wsA]))).rejects.toThrow(/forbidden/)
    await expect(as(B, () => q('select public.purge_workspace($1)', [wsA]))).rejects.toThrow(/forbidden/)
    const exp = (await as(A, () => q('select public.export_workspace_data($1) as d', [wsA])))[0].d as { transactions: unknown[]; workspace: { id: string } }
    expect(exp.workspace.id).toBe(wsA); expect(exp.transactions).toHaveLength(1)
  })
})

describe('Rôles dans un espace', () => {
  it('le comptable lit les données financières mais ne peut rien modifier', async () => {
    await as(ACC, async () => {
      expect(await q('select label from transactions')).toHaveLength(1)
      await expect(q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-02', 'X', 1, 'sale', 'bank', 'acc1')", [wsA])).rejects.toThrow(/row-level security/)
      expect(await q("update transactions set label = 'X' returning id")).toHaveLength(0)
      expect(await q('delete from transactions returning id')).toHaveLength(0)
      expect(await q('select * from audit_logs')).toHaveLength(0) // journal réservé au propriétaire
    })
  })
  it('le collaborateur écrit sur les données mais ne gère pas les membres', async () => {
    await as(COLLAB, async () => {
      expect(await q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-02', 'C', 1, 'sale', 'bank', 'c1') returning id", [wsA])).toHaveLength(1)
      await expect(q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [wsA, COLLAB])).rejects.toThrow(/row-level security/)
    })
  })
  it('les conversations de l\'assistant sont privées à leur auteur ; le comptable n\'y accède pas', async () => {
    const conv = await as(A, async () => (await q("insert into assistant_conversations (workspace_id, user_id, title) values ($1, $2, 't') returning id", [wsA, A]))[0].id as string)
    await as(A, () => q("insert into assistant_messages (workspace_id, conversation_id, role, content) values ($1, $2, 'user', 'hello')", [wsA, conv]))
    expect(await as(COLLAB, () => q('select * from assistant_messages'))).toHaveLength(0)
    expect(await as(ACC, () => q('select * from assistant_messages'))).toHaveLength(0)
    expect(await as(B, () => q('select * from assistant_messages'))).toHaveLength(0)
    expect(await as(A, () => q('select * from assistant_messages'))).toHaveLength(1)
  })
})

describe('Intégrité, audit, limitation de débit, stockage', () => {
  it('contraintes : doublon d\'import refusé, devise et type invalides refusés', async () => {
    await as(A, async () => {
      await expect(q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-01', 'dup', 1, 'sale', 'bank', 'k1')", [wsA])).rejects.toThrow(/duplicate key/)
      await expect(q("insert into transactions (workspace_id, date, label, amount_cents, currency, type, source, dedupe_key) values ($1, '2026-05-01', 'x', 1, 'eur', 'sale', 'bank', 'q')", [wsA])).rejects.toThrow(/check constraint/)
      await expect(q("insert into transactions (workspace_id, date, label, amount_cents, type, source, dedupe_key) values ($1, '2026-05-01', 'x', 1, 'bogus', 'bank', 'q2')", [wsA])).rejects.toThrow(/check constraint/)
      await expect(q("insert into documents (workspace_id, name, mime_type, size) values ($1, 'x.exe', 'application/x-msdownload', 10)", [wsA])).rejects.toThrow(/check constraint/)
      await expect(q("insert into documents (workspace_id, name, mime_type, size) values ($1, 'big.pdf', 'application/pdf', 99999999)", [wsA])).rejects.toThrow(/check constraint/)
    })
  })

  it('les montants sont des entiers exacts (pas de flottants)', async () => {
    const cols = await q("select data_type from information_schema.columns where table_schema = 'public' and column_name like '%\\_cents' escape '\\'")
    expect(cols.length).toBeGreaterThan(8)
    expect(cols.every((c) => c.data_type === 'bigint')).toBe(true)
  })

  it('l\'audit trace les rapprochements et corrections avec ancienne/nouvelle valeur', async () => {
    const tx = (await as(A, () => q("select id from transactions where label = 'SECRET A'")))[0].id as string
    const m = await as(A, async () => (await q("insert into reconciliation_matches (workspace_id, transaction_id, status, score) values ($1, $2, 'proposed', 80) returning id", [wsA, tx]))[0].id as string)
    await as(A, () => q("update reconciliation_matches set status = 'confirmed', origin = 'user' where id = $1", [m]))
    const logs = await as(A, () => q("select action, detail from audit_logs where entity = 'reconciliation_matches' order by id"))
    expect(logs.map((l) => l.action)).toEqual(['insert', 'update'])
    expect((logs[1].detail as { status: { from: string; to: string } }).status).toEqual({ from: 'proposed', to: 'confirmed' })
    expect(await as(B, () => q('select * from audit_logs where workspace_id = $1', [wsA]))).toHaveLength(0) // B ne voit pas le journal de A
  })

  it('limitation de débit : refuse au-delà du quota', async () => {
    const res: boolean[] = []
    for (let i = 0; i < 4; i++) res.push(await as(B, async () => (await q("select public.consume_rate_limit('t', 3, 3600) as ok"))[0].ok as boolean))
    expect(res).toEqual([true, true, true, false])
    await expect(as(B, () => q('select * from rate_limits'))).rejects.toThrow(/permission denied/)
  })

  it('stockage : bucket privé, chemin par espace', async () => {
    const b = (await q("select public, file_size_limit from storage.buckets where id = 'documents'"))[0]
    expect(b.public).toBe(false); expect(Number(b.file_size_limit)).toBe(10485760)
    await as(A, async () => { await q("insert into storage.objects (bucket_id, name) values ('documents', $1)", [`${wsA}/f.pdf`]) })
    await as(B, async () => {
      expect(await q('select name from storage.objects')).toHaveLength(0)
      await expect(q("insert into storage.objects (bucket_id, name) values ('documents', $1)", [`${wsA}/evil.pdf`])).rejects.toThrow(/row-level security/)
    })
    await as(ACC, async () => {
      expect(await q('select name from storage.objects')).toHaveLength(1)
      await expect(q("insert into storage.objects (bucket_id, name) values ('documents', $1)", [`${wsA}/acc.pdf`])).rejects.toThrow(/row-level security/)
    })
  })

  it('règles fiscales versionnées : lecture seule', async () => {
    expect((await as(B, () => q('select id from tax_rule_versions'))).length).toBe(4)
    await expect(as(B, () => q("update tax_rule_versions set contribution_rate_pct = 0"))).rejects.toThrow(/permission denied/)
  })

  it('bêta : un anonyme peut s\'inscrire mais jamais lire la liste', async () => {
    await as(null, async () => { await q("insert into beta_signups (email, consent) values ('x@exemple.fr', true)") })
    await expect(as(null, () => q('select email from beta_signups'))).rejects.toThrow(/permission denied/)
    await expect(as(null, () => q("insert into beta_signups (email, consent) values ('y@exemple.fr', false)"))).rejects.toThrow()
    await expect(as(null, () => q("insert into beta_signups (email, consent) values ('pas-un-mail', true)"))).rejects.toThrow()
    await expect(as(null, () => q("insert into beta_signups (email, consent) values ('X@exemple.fr', true)"))).rejects.toThrow(/duplicate/)
  })

  it('suppression de l\'espace : cascade complète', async () => {
    await as(B, () => q('select public.purge_workspace($1)', [wsB]))
    expect((await q('select count(*)::int as n from transactions where workspace_id = $1', [wsB]))[0].n).toBe(0)
    expect((await q('select count(*)::int as n from workspaces where id = $1', [wsB]))[0].n).toBe(0)
  })
})
