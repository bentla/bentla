import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import type { Transaction, TxSource, TxType } from './types.ts'
import { detectDecimal, parseAmount } from './money.ts'
import { diffDays, isValidISO, toISO } from './dates.ts'
import { categorize } from './categories.ts'
import { compact, stripAccents, uid } from './text.ts'

export interface Table { headers: string[]; rows: Record<string, string>[] }

export type FieldKey = 'date' | 'label' | 'amount' | 'debit' | 'credit' | 'currency' | 'type' | 'externalRef' | 'gross' | 'fee' | 'net' | 'status' | 'category'
export type ColumnMapping = Partial<Record<FieldKey, string>>

export const FIELD_LABELS: Record<FieldKey, string> = {
  date: 'Date', label: 'Libellé', amount: 'Montant', debit: 'Débit', credit: 'Crédit', currency: 'Devise', type: 'Type',
  externalRef: 'Référence externe', gross: 'Montant brut', fee: 'Frais', net: 'Montant net', status: 'Statut', category: 'Catégorie',
}

const norm = (h: string) => stripAccents(h.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim()

const ALIASES: Record<FieldKey, string[]> = {
  date: ['date', 'created utc', 'created', 'created date utc', 'date operation', 'date de l operation', 'date valeur', 'booking date', 'transaction date', 'date comptable', 'posted date', 'available on utc'],
  label: ['libelle', 'description', 'label', 'details', 'detail', 'intitule', 'objet', 'name', 'nom', 'memo', 'motif', 'libelle operation', 'reference', 'item title', 'subject'],
  amount: ['montant', 'amount', 'montant eur', 'amount eur', 'valeur', 'value'],
  debit: ['debit', 'debit eur', 'sortie', 'sorties', 'withdrawal', 'paid out'],
  credit: ['credit', 'credit eur', 'entree', 'entrees', 'deposit', 'paid in'],
  currency: ['devise', 'currency', 'monnaie', 'currency code'],
  type: ['type', 'transaction type', 'type de transaction', 'type operation', 'categorie operation'],
  externalRef: ['id', 'transaction id', 'transaction id', 'reference externe', 'balance transaction id', 'source', 'txn id', 'id transaction', 'payment id', 'reference txn id'],
  gross: ['gross', 'brut', 'montant brut', 'gross amount'],
  fee: ['fee', 'frais', 'fees', 'commission'],
  net: ['net', 'montant net', 'net amount'],
  status: ['status', 'statut', 'etat'],
  category: ['category', 'categorie', 'rubrique'],
}

export function detectMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {}
  const used = new Set<string>()
  const normed = headers.map((h) => ({ h, n: norm(h) }))
  for (const key of Object.keys(ALIASES) as FieldKey[]) {
    const aliases = ALIASES[key]
    let found = normed.find((x) => !used.has(x.h) && aliases.includes(x.n))
    if (!found) found = normed.find((x) => !used.has(x.h) && aliases.some((a) => a.length > 3 && x.n.includes(a)) && key !== 'externalRef')
    if (found) { mapping[key] = found.h; used.add(found.h) }
  }
  // Priorité d'une paire débit/crédit sur un montant ambigu
  if (mapping.debit && mapping.credit && mapping.amount && !headers.some((h) => norm(h) === 'montant' || norm(h) === 'amount')) delete mapping.amount
  return mapping
}

export function detectSource(headers: string[]): TxSource {
  const n = new Set(headers.map(norm))
  const has = (...k: string[]) => k.every((x) => n.has(x))
  if (has('fee', 'net') && (n.has('created utc') || n.has('created') || n.has('created date utc')) && (n.has('type') || n.has('amount'))) return 'stripe'
  if (has('gross', 'net') && (n.has('transaction id') || n.has('type') || n.has('from email address'))) return 'paypal'
  if (has('brut', 'net', 'frais') && n.has('type')) return 'paypal'
  return 'bank'
}

// ─── Lecture de fichiers ────────────────────────────────────────────────────────
function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? ''
  const counts: [string, number][] = [[';', 0], [',', 0], ['\t', 0], ['|', 0]]
  let inQ = false
  for (const ch of first) {
    if (ch === '"') inQ = !inQ
    else if (!inQ) for (const c of counts) if (c[0] === ch) c[1]++
  }
  counts.sort((a, b) => b[1] - a[1])
  return counts[0][1] > 0 ? counts[0][0] : ','
}

export function parseCsvText(textIn: string): Table {
  const text = textIn.replace(/^\uFEFF/, '')
  const parsed = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: 'greedy' })
  const data = (parsed.data as string[][]).map((r) => r.map((c) => String(c ?? '').trim()))
  if (!data.length) return { headers: [], rows: [] }
  // Certains exports bancaires ont des lignes de titre avant la vraie ligne de colonnes : on cherche la première ligne « large ».
  const filled = (r: string[]) => r.filter((c) => c !== '').length
  const maxFilled = Math.max(...data.slice(0, 30).map(filled))
  const hi = Math.max(0, data.findIndex((r) => filled(r) >= Math.max(2, Math.ceil(maxFilled * 0.7))))
  const headers = data[hi].map((h, i) => h || `Colonne ${i + 1}`)
  const rows = data.slice(hi + 1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])))
  return { headers, rows }
}

export function parseXlsx(buf: ArrayBuffer | Uint8Array): Table {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) return { headers: [], rows: [] }
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' })
  const hi = aoa.findIndex((r) => r.filter((c) => c !== '').length >= 2)
  if (hi < 0) return { headers: [], rows: [] }
  const headers = (aoa[hi] as unknown[]).map((h, i) => String(h ?? '').trim() || `Colonne ${i + 1}`)
  const rows = aoa.slice(hi + 1).filter((r) => r.some((c) => c !== '')).map((r) =>
    Object.fromEntries(headers.map((h, i) => {
      const c = (r as unknown[])[i]
      if (c instanceof Date) return [h, toISO(new Date(Date.UTC(c.getFullYear(), c.getMonth(), c.getDate())))]
      return [h, c === undefined || c === null ? '' : String(c)]
    })))
  return { headers, rows }
}

export async function readTableFromFile(file: File): Promise<Table> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return parseXlsx(await file.arrayBuffer())
  return parseCsvText(await file.text())
}

// ─── Dates ──────────────────────────────────────────────────────────────────────
export type DateOrder = 'dmy' | 'mdy'
export function detectDateOrder(values: string[]): DateOrder {
  let dmy = 0; let mdy = 0
  for (const v of values) {
    const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/.exec(v.trim())
    if (!m) continue
    if (Number(m[1]) > 12) dmy++
    else if (Number(m[2]) > 12) mdy++
  }
  return mdy > dmy ? 'mdy' : 'dmy'
}

export function parseDateValue(raw: string, order: DateOrder = 'dmy'): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return isValidISO(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null
  m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(s)
  if (m) return isValidISO(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null
  m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/.exec(s)
  if (m) {
    let [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (y < 100) y += 2000
    const [d, mo] = order === 'dmy' ? [a, b] : [b, a]
    a = d; b = mo
    const iso = `${y}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`
    return isValidISO(iso) ? iso : null
  }
  return null
}

// ─── Classification ─────────────────────────────────────────────────────────────
const PAYOUT_RE = /\b(stripe|paypal|sumup|payplug|mollie|adyen|shopify|payout|versement plateforme)\b/i
const TRANSFER_RE = /(virement interne|vir(ement)? (compte|cpte)|compte a compte|transfert (interne|entre)|epargne|livret|mouvement interne)/i
const REFUND_RE = /(rembours|refund|avoir\b|remb\b)/i

export function classifyBank(label: string, amountCents: number): TxType {
  const l = stripAccents(label)
  if (TRANSFER_RE.test(l)) return 'transfer'
  if (amountCents > 0 && PAYOUT_RE.test(l)) return 'payout'
  if (REFUND_RE.test(l)) return 'refund'
  if (/frais|commission|cotisation carte|agios/i.test(l) && amountCents < 0) return 'fee'
  return amountCents >= 0 ? 'sale' : 'expense'
}

function classifyStripe(type: string, amount: number): TxType | null {
  const t = type.toLowerCase()
  if (/payout/.test(t)) return amount <= 0 ? 'payout' : 'transfer'
  if (/refund/.test(t)) return 'refund'
  if (/stripe_fee|network_cost|billing|fee$|^fee/.test(t) && !/charge/.test(t)) return 'fee'
  if (/^(charge|payment)$|payment_capture|charge$|^payment/.test(t)) return amount >= 0 ? 'sale' : 'refund'
  if (/transfer/.test(t)) return 'transfer'
  return null
}

function classifyPaypal(type: string, gross: number): TxType | null {
  const t = stripAccents(type.toLowerCase())
  if (/refund|rembours/.test(t)) return 'refund'
  if (/withdraw|retrait|transfer to bank|virement vers/.test(t)) return 'payout'
  if (/bank deposit|depot|virement bancaire|add funds|currency conversion|conversion de devise|hold|reserve/.test(t)) return 'transfer'
  if (/^fee|frais/.test(t)) return 'fee'
  if (/payment|paiement|checkout|invoice|facture|subscription|abonnement|donation|website|express|mobile/.test(t)) return gross >= 0 ? 'sale' : 'expense'
  return null
}

// ─── Normalisation ──────────────────────────────────────────────────────────────
export interface NormalizeOptions {
  source: TxSource
  mapping: ColumnMapping
  accountId?: string | null
  batchId?: string | null
  defaultCurrency?: string
}
export interface NormalizeResult {
  transactions: Transaction[]
  skipped: { row: number; reason: string }[]
  warnings: string[]
}

export function normalizeRows(table: Table, opts: NormalizeOptions): NormalizeResult {
  const { mapping: m, source } = opts
  const get = (r: Record<string, string>, k: FieldKey) => (m[k] ? r[m[k]!] ?? '' : '')
  const warnings: string[] = []
  const skipped: { row: number; reason: string }[] = []
  if (!m.date) warnings.push('Colonne « date » non reconnue.')
  if (!m.amount && !m.gross && !(m.debit || m.credit)) warnings.push('Aucune colonne de montant reconnue.')

  const amountSample = table.rows.slice(0, 50).flatMap((r) => [get(r, 'amount'), get(r, 'gross'), get(r, 'debit'), get(r, 'credit'), get(r, 'fee'), get(r, 'net')])
  const decimal = detectDecimal(amountSample.filter(Boolean))
  const dates = table.rows.slice(0, 100).map((r) => get(r, 'date'))
  const order = detectDateOrder(dates)
  const ambiguousDates = dates.some((d) => /^\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}/.test(d)) &&
    !dates.some((d) => { const x = /^(\d{1,2})[/.\-](\d{1,2})/.exec(d.trim()); return !!x && (Number(x[1]) > 12 || Number(x[2]) > 12) })
  if (ambiguousDates) warnings.push('Format de date ambigu (jj/mm ou mm/jj) : interprété en jj/mm/aaaa. Vérifiez les dates importées.')

  const out: Transaction[] = []
  const seen = new Map<string, number>()

  table.rows.forEach((r, idx) => {
    const rowNo = idx + 2
    const date = parseDateValue(get(r, 'date'), order)
    if (!date) { skipped.push({ row: rowNo, reason: 'Date illisible' }); return }

    let gross: number | null = m.gross ? parseAmount(get(r, 'gross'), decimal) : null
    let amount: number | null = m.amount ? parseAmount(get(r, 'amount'), decimal) : null
    if (amount === null && (m.debit || m.credit)) {
      const d = parseAmount(get(r, 'debit'), decimal); const c = parseAmount(get(r, 'credit'), decimal)
      if (d !== null || c !== null) amount = (c ?? 0) - Math.abs(d ?? 0)
    }
    if (gross === null) gross = amount
    if (gross === null) { skipped.push({ row: rowNo, reason: 'Montant illisible' }); return }
    const fee = Math.abs(m.fee ? parseAmount(get(r, 'fee'), decimal) ?? 0 : 0)
    const netParsed = m.net ? parseAmount(get(r, 'net'), decimal) : null
    const net = netParsed ?? (gross >= 0 ? gross - fee : gross)
    if (gross === 0 && fee === 0) { skipped.push({ row: rowNo, reason: 'Montant nul' }); return }

    const typeRaw = get(r, 'type')
    const labelRaw = get(r, 'label') || typeRaw || '(sans libellé)'
    const flags: string[] = []
    let type: TxType | null = null
    if (source === 'stripe') type = classifyStripe(typeRaw, gross)
    else if (source === 'paypal') type = classifyPaypal(typeRaw, gross)
    if (!type) {
      if (source === 'stripe' || source === 'paypal') flags.push('type_inconnu')
      type = classifyBank(`${labelRaw} ${typeRaw}`, gross)
    }
    const status = stripAccents(get(r, 'status').toLowerCase())
    if (/pending|en attente|failed|echou|denied|refuse|cancel|annul/.test(status)) {
      skipped.push({ row: rowNo, reason: `Statut « ${get(r, 'status')} » ignoré` }); return
    }
    const extRef = get(r, 'externalRef').trim() || null
    const label = source === 'paypal' && get(r, 'label') && typeRaw ? `${get(r, 'label')} — ${typeRaw}` : labelRaw
    const base = extRef ? `${source}|${extRef}` : `${source}|${date}|${gross}|${compact(label)}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)

    out.push({
      id: uid('tx'), date, label, amountCents: gross, currency: (get(r, 'currency') || opts.defaultCurrency || 'EUR').toUpperCase().slice(0, 3),
      type, source, accountId: opts.accountId ?? null, externalRef: extRef, feeCents: fee, netCents: net,
      category: m.category && get(r, 'category') ? get(r, 'category') : type === 'expense' ? categorize(label) : type === 'fee' ? (source === 'bank' ? 'bank_fees' : 'payment_fees') : null,
      batchId: opts.batchId ?? null, dedupeKey: n === 1 ? base : `${base}#${n}`,
      receiptNotNeeded: false, snoozedUntil: null, flags,
    })
  })
  return { transactions: out, skipped, warnings }
}

export interface MergeResult { merged: Transaction[]; inserted: Transaction[]; duplicates: Transaction[] }

/** Ajoute les nouvelles transactions et écarte celles déjà importées (même clé de dédoublonnage). */
export function mergeTransactions(existing: Transaction[], incoming: Transaction[]): MergeResult {
  const keys = new Set(existing.map((t) => t.dedupeKey))
  const inserted: Transaction[] = []; const duplicates: Transaction[] = []
  for (const t of incoming) (keys.has(t.dedupeKey) ? duplicates : inserted).push(t)
  return { merged: reconcilePayouts([...existing, ...inserted]), inserted, duplicates }
}

/**
 * Un versement Stripe/PayPal apparaît deux fois : côté plateforme (sortie) et côté banque (entrée).
 * L'entrée bancaire correspondante est un « versement », jamais une nouvelle vente.
 */
export function reconcilePayouts(txs: Transaction[]): Transaction[] {
  const platformPayouts = txs.filter((t) => t.type === 'payout' && t.source !== 'bank')
  if (!platformPayouts.length) return txs
  const used = new Set<string>()
  const result = txs.map((t) => ({ ...t }))
  for (const p of platformPayouts) {
    const target = Math.abs(p.netCents || p.amountCents)
    const cand = result
      .filter((b) => b.source === 'bank' && !used.has(b.id) && b.amountCents === target && b.type !== 'transfer' && Math.abs(diffDays(b.date, p.date)) <= 5)
      .sort((a, b) => Math.abs(diffDays(a.date, p.date)) - Math.abs(diffDays(b.date, p.date)))[0]
    if (cand) { used.add(cand.id); cand.type = 'payout'; cand.category = null; if (!cand.flags.includes('versement_apparie')) cand.flags.push('versement_apparie') }
  }
  return result
}
