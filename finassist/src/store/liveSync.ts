// Synchronisation Supabase : charge l'espace, puis envoie les DIFFÉRENCES (upsert/suppression) après chaque modification locale.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppData } from '../domain/types.ts'
import {
  DB_TABLES, accountRow, allocationRows, batchRow, companyRow, documentRow, extractionRow, invoiceRow, matchRow, reminderRow, rowsToAppData, transactionRow, type DbRows, type Row,
} from '../domain/dbMapping.ts'

export interface LiveContext { workspaceId: string; data: AppData }

export async function loadWorkspace(sb: SupabaseClient, preferred?: string | null): Promise<LiveContext | null> {
  const { data: members, error } = await sb.from('workspace_members').select('workspace_id, role').order('created_at')
  if (error) throw error
  const ws = (members ?? []).find((m) => m.workspace_id === preferred)?.workspace_id ?? members?.[0]?.workspace_id
  if (!ws) return null
  const rows: Record<string, Row[]> = {}
  await Promise.all(DB_TABLES.map(async (t) => {
    const q = sb.from(t).select('*').eq('workspace_id', ws)
    const { data, error: e } = await (t === 'transactions' ? q.order('date', { ascending: false }).limit(20000) : q)
    if (e) throw e
    rows[t] = data ?? []
  }))
  const { data: prof } = await sb.from('profiles').select('first_name, last_name').maybeSingle()
  return { workspaceId: ws, data: rowsToAppData(rows as unknown as DbRows, prof ?? {}) }
}

export async function createWorkspace(sb: SupabaseClient, name: string): Promise<string> {
  const { data, error } = await sb.rpc('create_workspace', { p_name: name })
  if (error) throw error
  return data as string
}

type Item = { id: string }
const changed = <T extends Item>(prev: T[], next: T[]) => {
  const before = new Map(prev.map((x) => [x.id, x]))
  const after = new Set(next.map((x) => x.id))
  return { upserts: next.filter((x) => before.get(x.id) !== x), deletes: prev.filter((x) => !after.has(x.id)).map((x) => x.id) }
}
const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n))

export function createLiveSync(sb: SupabaseClient, ws: string) {
  const up = async (table: string, rows: Row[], onConflict = 'id') => {
    for (const c of chunks(rows, 500)) { const { error } = await sb.from(table).upsert(c, { onConflict }); if (error) throw error }
  }
  const del = async (table: string, ids: string[]) => {
    for (const c of chunks(ids, 200)) { const { error } = await sb.from(table).delete().in('id', c).eq('workspace_id', ws); if (error) throw error }
  }

  async function push(prev: AppData, next: AppData): Promise<void> {
    if (prev === next) return
    const acc = changed(prev.accounts, next.accounts)
    const bat = changed(prev.batches, next.batches)
    const doc = changed(prev.documents, next.documents)
    const inv = changed(prev.invoices, next.invoices)
    const tx = changed(prev.transactions, next.transactions)
    const mt = changed(prev.matches, next.matches)
    const rem = changed(prev.reminders, next.reminders)

    await up('financial_accounts', acc.upserts.map((a) => accountRow(ws, a)))
    await up('import_batches', bat.upserts.map((b) => batchRow(ws, b)))
    await up('documents', doc.upserts.map((d) => documentRow(ws, d)))
    await up('document_extractions', doc.upserts.map((d) => extractionRow(ws, d)).filter(Boolean) as Row[], 'document_id')
    await up('invoices', inv.upserts.map((i) => invoiceRow(ws, i)))
    // documents.invoice_id (clé circulaire documents ↔ invoices) : renseigné une fois les deux côtés écrits
    for (const d of doc.upserts.filter((x) => x.invoiceId)) { const { error } = await sb.from('documents').update({ invoice_id: d.invoiceId }).eq('id', d.id); if (error) throw error }
    await up('transactions', tx.upserts.map((t) => transactionRow(ws, t)))
    await up('reconciliation_matches', mt.upserts.map((m) => matchRow(ws, m)))
    if (mt.upserts.length) {
      const ids = mt.upserts.map((m) => m.id)
      for (const c of chunks(ids, 200)) { const { error } = await sb.from('reconciliation_allocations').delete().in('match_id', c); if (error) throw error }
      await up('reconciliation_allocations', mt.upserts.flatMap((m) => allocationRows(ws, m)), 'id')
    }
    await up('reminders', rem.upserts.map((r) => reminderRow(ws, r)))

    if (prev.company !== next.company && next.company) await up('companies', [companyRow(ws, next.company)], 'workspace_id')
    if (prev.settings !== next.settings) {
      await up('tax_settings', [{ workspace_id: ws, contribution_rate_override: next.settings.contributionRateOverride, vat_period_days: next.settings.vatPeriodDays, match_config: next.settings.match }], 'workspace_id')
    }
    if (prev.dismissedAnomalies !== next.dismissedAnomalies) {
      const rows = Object.entries(next.dismissedAnomalies).filter(([k, v]) => prev.dismissedAnomalies[k] !== v).map(([k, v]) => ({ workspace_id: ws, anomaly_key: k, status: 'dismissed', dismissed_at: v || new Date().toISOString() }))
      await up('anomalies', rows, 'workspace_id,anomaly_key')
    }

    await del('reminders', rem.deletes)
    await del('reconciliation_matches', mt.deletes)
    await del('transactions', tx.deletes)
    await del('invoices', inv.deletes)
    const removedDocs = prev.documents.filter((d) => doc.deletes.includes(d.id) && d.storagePath).map((d) => d.storagePath!)
    if (removedDocs.length) await sb.storage.from('documents').remove(removedDocs)
    await del('documents', doc.deletes)
    await del('import_batches', bat.deletes)
    await del('financial_accounts', acc.deletes)
  }

  return { push }
}
