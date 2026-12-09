// Conversion pure entre les lignes Postgres (snake_case) et les objets du domaine (camelCase).
// Partagée entre le navigateur (persistance) et l'Edge Function de l'assistant (lecture).
import type {
  AppData, CompanyProfile, DocumentRecord, Extraction, FinancialAccount, ImportBatch, Invoice, Match, Reminder, Transaction, AssistantMessage,
} from './types.ts'
import { DEFAULT_MATCH_CONFIG, DEFAULT_SETTINGS, emptyData } from './types.ts'

export type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const camel = (k: string) => k.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase())
export const toSnakeRow = (o: Record<string, unknown>): Row => Object.fromEntries(Object.entries(o).map(([k, v]) => [snake(k), v === undefined ? null : v]))
export const toCamelObj = <T>(r: Row): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])) as T

export interface DbRows {
  companies: Row[]; tax_settings: Row[]; financial_accounts: Row[]; import_batches: Row[]; documents: Row[]; document_extractions: Row[]
  invoices: Row[]; transactions: Row[]; reconciliation_matches: Row[]; reconciliation_allocations: Row[]; reminders: Row[]; anomalies: Row[]; assistant_messages: Row[]
}
export const DB_TABLES: (keyof DbRows)[] = ['companies', 'tax_settings', 'financial_accounts', 'import_batches', 'documents', 'document_extractions', 'invoices', 'transactions', 'reconciliation_matches', 'reconciliation_allocations', 'reminders', 'anomalies', 'assistant_messages']

const iso = (v: unknown): string | null => (v ? String(v).slice(0, 10) : null)
const ts = (v: unknown): string | null => (v ? new Date(String(v)).toISOString() : null)
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

export function rowsToAppData(rows: DbRows, profile: { first_name?: string | null; last_name?: string | null } = {}): AppData {
  const d = emptyData()
  const c = rows.companies[0]
  if (c) {
    d.company = {
      firstName: c.first_name ?? profile.first_name ?? '', lastName: c.last_name ?? profile.last_name ?? '', companyName: c.company_name ?? '', country: c.country, legalStatus: c.legal_status,
      taxRegime: c.tax_regime, activity: c.activity, vatSubject: !!c.vat_subject, vatRegime: c.vat_regime, vatBasis: c.vat_basis, hasAccountant: c.has_accountant, goal: c.goal, onboarded: !!c.onboarded,
    } as CompanyProfile
  }
  const ts0 = rows.tax_settings[0]
  d.settings = {
    ...DEFAULT_SETTINGS,
    match: { ...DEFAULT_MATCH_CONFIG, ...(ts0?.match_config ?? {}) },
    contributionRateOverride: num(ts0?.contribution_rate_override), vatPeriodDays: (ts0?.vat_period_days ?? 90) as 30 | 90,
  }
  d.accounts = rows.financial_accounts.map((r): FinancialAccount => ({ id: r.id, name: r.name, kind: r.kind, currency: r.currency, openingBalanceCents: num(r.opening_balance_cents) }))
  d.batches = rows.import_batches.map((r): ImportBatch => ({ id: r.id, filename: r.filename, source: r.source, accountId: r.account_id, importedAt: ts(r.imported_at)!, rowCount: r.row_count, insertedCount: r.inserted_count, duplicateCount: r.duplicate_count, skippedCount: r.skipped_count }))
  const ext = new Map(rows.document_extractions.map((e) => [e.document_id as string, e]))
  d.documents = rows.documents.map((r): DocumentRecord => ({
    id: r.id, name: r.name, mimeType: r.mime_type, size: Number(r.size), status: r.status, uploadedAt: ts(r.uploaded_at)!, storagePath: r.storage_path, contentHash: r.content_hash,
    extraction: (ext.get(r.id)?.data as Extraction) ?? null, errorMessage: r.error_message, invoiceId: r.invoice_id, corrections: (ext.get(r.id)?.corrections as DocumentRecord['corrections']) ?? [],
  }))
  d.invoices = rows.invoices.map((r): Invoice => ({
    id: r.id, direction: r.direction, number: r.number, partyName: r.party_name, vatNumber: r.vat_number, issueDate: iso(r.issue_date), dueDate: iso(r.due_date),
    totalHtCents: num(r.total_ht_cents), vatCents: num(r.vat_cents), totalTtcCents: num(r.total_ttc_cents), currency: (r.currency ?? 'EUR').trim(), vatBreakdown: r.vat_breakdown ?? [],
    category: r.category, documentId: r.document_id, cancelled: !!r.cancelled, paymentReference: r.payment_reference, createdAt: ts(r.created_at)!,
  }))
  d.transactions = rows.transactions.map((r): Transaction => ({
    id: r.id, date: iso(r.date)!, label: r.label, amountCents: Number(r.amount_cents), currency: (r.currency ?? 'EUR').trim(), type: r.type, source: r.source, accountId: r.account_id,
    externalRef: r.external_ref, feeCents: Number(r.fee_cents ?? 0), netCents: Number(r.net_cents ?? 0), category: r.category, batchId: r.batch_id, dedupeKey: r.dedupe_key,
    receiptNotNeeded: !!r.receipt_not_needed, snoozedUntil: iso(r.snoozed_until), flags: r.flags ?? [],
  }))
  const allocs = new Map<string, { invoiceId: string; amountCents: number }[]>()
  for (const a of rows.reconciliation_allocations) allocs.set(a.match_id, [...(allocs.get(a.match_id) ?? []), { invoiceId: a.invoice_id, amountCents: Number(a.amount_cents) }])
  d.matches = rows.reconciliation_matches.map((r): Match => ({
    id: r.id, transactionId: r.transaction_id, status: r.status, score: r.score, reasons: r.reasons ?? [], allocations: allocs.get(r.id) ?? [], origin: r.origin, createdAt: ts(r.created_at)!, decidedAt: ts(r.decided_at),
  }))
  d.reminders = rows.reminders.map((r): Reminder => ({ id: r.id, invoiceId: r.invoice_id, level: r.level, subject: r.subject, body: r.body, createdAt: ts(r.created_at)!, markedSentAt: ts(r.marked_sent_at) }))
  d.dismissedAnomalies = Object.fromEntries(rows.anomalies.filter((a) => a.status === 'dismissed').map((a) => [a.anomaly_key, ts(a.dismissed_at) ?? '']))
  d.messages = rows.assistant_messages.map((r): AssistantMessage => ({ id: r.id, role: r.role, text: r.content, at: ts(r.created_at)!, sources: r.sources ?? [], actions: r.actions ?? [] }))
  return d
}

// ─── Objets → lignes (écriture) ──────────────────────────────────────────────────
export const accountRow = (ws: string, a: FinancialAccount): Row => ({ id: a.id, workspace_id: ws, name: a.name, kind: a.kind, currency: a.currency, opening_balance_cents: a.openingBalanceCents })
export const batchRow = (ws: string, b: ImportBatch): Row => ({ id: b.id, workspace_id: ws, filename: b.filename, source: b.source, account_id: b.accountId, imported_at: b.importedAt, row_count: b.rowCount, inserted_count: b.insertedCount, duplicate_count: b.duplicateCount, skipped_count: b.skippedCount })
export const documentRow = (ws: string, d: DocumentRecord): Row => ({ id: d.id, workspace_id: ws, name: d.name, mime_type: d.mimeType, size: d.size, status: d.status, storage_path: d.storagePath, content_hash: d.contentHash, error_message: d.errorMessage, uploaded_at: d.uploadedAt })
export const extractionRow = (ws: string, d: DocumentRecord): Row | null => (d.extraction ? { workspace_id: ws, document_id: d.id, data: d.extraction, confidence: Math.max(0, Math.min(1, d.extraction.confidence)), corrections: d.corrections } : null)
export const invoiceRow = (ws: string, i: Invoice): Row => ({
  id: i.id, workspace_id: ws, direction: i.direction, number: i.number, party_name: i.partyName, vat_number: i.vatNumber, issue_date: i.issueDate, due_date: i.dueDate,
  total_ht_cents: i.totalHtCents, vat_cents: i.vatCents, total_ttc_cents: i.totalTtcCents, currency: i.currency, vat_breakdown: i.vatBreakdown, category: i.category,
  document_id: i.documentId, cancelled: i.cancelled, payment_reference: i.paymentReference,
})
export const transactionRow = (ws: string, t: Transaction): Row => ({
  id: t.id, workspace_id: ws, date: t.date, label: t.label, amount_cents: t.amountCents, currency: t.currency, type: t.type, source: t.source, account_id: t.accountId,
  external_ref: t.externalRef, fee_cents: t.feeCents, net_cents: t.netCents, category: t.category, batch_id: t.batchId, dedupe_key: t.dedupeKey,
  receipt_not_needed: t.receiptNotNeeded, snoozed_until: t.snoozedUntil, flags: t.flags,
})
export const matchRow = (ws: string, m: Match): Row => ({ id: m.id, workspace_id: ws, transaction_id: m.transactionId, status: m.status, score: m.score, reasons: m.reasons, origin: m.origin, created_at: m.createdAt, decided_at: m.decidedAt })
export const allocationRows = (ws: string, m: Match): Row[] => m.allocations.map((a) => ({ workspace_id: ws, match_id: m.id, invoice_id: a.invoiceId, amount_cents: a.amountCents }))
export const reminderRow = (ws: string, r: Reminder): Row => ({ id: r.id, workspace_id: ws, invoice_id: r.invoiceId, level: r.level, subject: r.subject, body: r.body, created_at: r.createdAt, marked_sent_at: r.markedSentAt })
export const companyRow = (ws: string, c: CompanyProfile): Row => ({
  workspace_id: ws, first_name: c.firstName, last_name: c.lastName, company_name: c.companyName, country: c.country, legal_status: c.legalStatus, tax_regime: c.taxRegime, activity: c.activity,
  vat_subject: c.vatSubject, vat_regime: c.vatRegime, vat_basis: c.vatBasis, has_accountant: c.hasAccountant, goal: c.goal, onboarded: c.onboarded, updated_at: new Date().toISOString(),
})
