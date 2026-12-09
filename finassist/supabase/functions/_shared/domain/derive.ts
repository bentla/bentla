import type { AppData, Invoice, Match, Transaction } from './types.ts'
import { diffDays } from './dates.ts'
import { getCategory } from './categories.ts'

export const expectedTxAmount = (inv: Invoice): number | null =>
  inv.totalTtcCents === null ? null : inv.direction === 'sale' ? inv.totalTtcCents : -inv.totalTtcCents

/** Somme des allocations CONFIRMÉES pour une facture (signée côté « encaissement »/« décaissement » absolu). */
export function paidCents(inv: Invoice, matches: Match[]): number {
  let total = 0
  for (const m of matches) {
    if (m.status !== 'confirmed') continue
    for (const a of m.allocations) if (a.invoiceId === inv.id) total += a.amountCents
  }
  // allocations stockées en valeur absolue côté facture : un remboursement a une allocation négative
  return total
}
export const outstandingCents = (inv: Invoice, matches: Match[]): number | null =>
  inv.totalTtcCents === null ? null : inv.totalTtcCents - paidCents(inv, matches)

export type InvoiceStatus = 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled' | 'to_check'

export interface InvoiceState {
  status: InvoiceStatus
  paidCents: number
  outstandingCents: number | null
  daysLate: number
  reason: string | null
}

/** Dernière date couverte par les transactions importées de type encaissement (null si aucune). */
export function incomeCoverageEnd(txs: Transaction[]): string | null {
  let max: string | null = null
  for (const t of txs) if (t.amountCents > 0 && (!max || t.date > max)) max = t.date
  return max
}
export function expenseCoverageEnd(txs: Transaction[]): string | null {
  let max: string | null = null
  for (const t of txs) if (t.amountCents < 0 && (!max || t.date > max)) max = t.date
  return max
}

export function invoiceState(inv: Invoice, data: Pick<AppData, 'matches' | 'transactions'>, now: string): InvoiceState {
  const paid = paidCents(inv, data.matches)
  const out = outstandingCents(inv, data.matches)
  const base = { paidCents: paid, outstandingCents: out, daysLate: 0 }
  if (inv.cancelled) return { ...base, status: 'cancelled', reason: null }
  if (inv.totalTtcCents === null) return { ...base, status: 'to_check', reason: 'Montant TTC manquant' }
  if (out !== null && out <= 0 && paid > 0) return { ...base, status: 'paid', reason: null }
  const pending = data.matches.some((m) => (m.status === 'proposed' || m.status === 'ambiguous') && m.allocations.some((a) => a.invoiceId === inv.id))
  if (pending) return { ...base, status: 'to_check', reason: 'Un paiement possible attend votre validation' }
  const due = inv.dueDate
  if (!due && !inv.issueDate) return { ...base, status: 'to_check', reason: 'Aucune date sur la facture' }
  const dueDate = due ?? inv.issueDate!
  const late = Math.max(0, diffDays(now, dueDate))
  if (paid > 0 && out! > 0) {
    if (late > 0) return { ...base, status: 'overdue', daysLate: late, reason: 'Paiement partiel reçu, solde en retard' }
    return { ...base, status: 'partial', reason: null }
  }
  if (late > 0) {
    const cov = incomeCoverageEnd(data.transactions)
    const field = inv.direction === 'sale' ? cov : expenseCoverageEnd(data.transactions)
    // On ne dit « impayée » que si les relevés importés couvrent la période d'échéance.
    if (!field) return { ...base, status: 'to_check', reason: 'Aucun relevé importé : impossible de savoir si elle est payée' }
    if (field < dueDate) return { ...base, status: 'to_check', reason: `Vos relevés s'arrêtent au ${field}, avant l'échéance` }
    return { ...base, status: 'overdue', daysLate: late, reason: null }
  }
  return { ...base, status: 'pending', reason: null }
}

// ─── Transactions : statut de rapprochement ─────────────────────────────────────
export type ReconStatus = 'confirmed' | 'proposed' | 'ambiguous' | 'missing_receipt' | 'to_review' | 'no_receipt_needed' | 'snoozed'

export const needsReceipt = (t: Transaction): boolean =>
  t.type === 'expense' && !t.receiptNotNeeded && getCategory(t.category).needsReceipt

export function reconStatus(t: Transaction, matches: Match[], now: string): ReconStatus {
  const ms = matches.filter((m) => m.transactionId === t.id)
  if (ms.some((m) => m.status === 'confirmed')) return 'confirmed'
  if (ms.some((m) => m.status === 'ambiguous')) return 'ambiguous'
  if (ms.some((m) => m.status === 'proposed')) return 'proposed'
  if (t.type === 'payout' || t.type === 'transfer' || t.type === 'fee' || t.receiptNotNeeded) return 'no_receipt_needed'
  if (t.type === 'expense') {
    if (!getCategory(t.category).needsReceipt) return 'no_receipt_needed'
    if (t.snoozedUntil && t.snoozedUntil >= now) return 'snoozed'
    return 'missing_receipt'
  }
  if (t.flags.includes('type_inconnu') || t.type === 'other') return 'to_review'
  if (t.type === 'sale' || t.type === 'refund') return 'to_review'
  return 'to_review'
}

export const RECON_LABEL: Record<ReconStatus, string> = {
  confirmed: 'Correspondance confirmée', proposed: 'Correspondance proposée', ambiguous: 'Plusieurs correspondances possibles',
  missing_receipt: 'Justificatif manquant', to_review: 'Transaction à vérifier', no_receipt_needed: 'Aucune facture nécessaire', snoozed: 'Vérification reportée',
}

export const invoiceHasPayment = (inv: Invoice, matches: Match[]): boolean =>
  matches.some((m) => m.status === 'confirmed' && m.allocations.some((a) => a.invoiceId === inv.id))
