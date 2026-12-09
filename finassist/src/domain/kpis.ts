import type { AppData, Transaction } from './types.ts'
import { addMonths, inPeriod, monthKey, startOfMonth, type Period } from './dates.ts'
import { categoryLabel } from './categories.ts'
import { invoiceState, reconStatus } from './derive.ts'
import { sum } from './money.ts'
import { detectAnomalies, type Anomaly } from './anomalies.ts'

export interface Kpi<T = number> { value: T; complete: boolean; caveat?: string }

export interface Dashboard {
  hasTransactions: boolean
  receivedCents: Kpi
  spentCents: Kpi
  feesCents: number
  netCashflowCents: number
  bankBalanceCents: Kpi<number | null>
  unpaidCents: Kpi
  unpaidCount: number
  overdueCount: number
  missingReceipts: number
  toReview: number
  reconciliationRate: Kpi<number | null>
  monthly: { month: string; label: string; income: number; expenses: number; balance: number | null }[]
  byCategory: { id: string; label: string; cents: number }[]
  anomalies: Anomaly[]
  topActions: { id: string; label: string; detail: string; to: string; severity: 'high' | 'medium' | 'low' }[]
}

const isRevenue = (t: Transaction) => t.type === 'sale' || t.type === 'refund'

/** Recettes encaissées : ventes brutes − remboursements. Versements Stripe/PayPal et transferts exclus (jamais comptés deux fois). */
export const revenueOf = (txs: Transaction[]): number => sum(txs.filter(isRevenue).map((t) => t.amountCents))

/** Dépenses : opérations de type dépense + frais de plateformes (en valeur absolue). Les frais Stripe/PayPal sont portés par la vente. */
export function spendOf(txs: Transaction[]): { expenses: number; fees: number } {
  const expenses = sum(txs.filter((t) => t.type === 'expense' || (t.type === 'fee')).map((t) => Math.abs(t.amountCents)))
  const fees = sum(txs.filter((t) => isRevenue(t) && t.feeCents > 0).map((t) => t.feeCents))
  return { expenses, fees }
}

export function buildDashboard(data: AppData, period: Period, now: string): Dashboard {
  const txs = data.transactions
  const inP = txs.filter((t) => inPeriod(t.date, period))
  const { expenses, fees } = spendOf(inP)
  const hasTx = txs.length > 0
  const noTxCaveat = hasTx ? undefined : 'Aucune transaction importée'

  const states = data.invoices.filter((i) => i.direction === 'sale').map((i) => ({ i, s: invoiceState(i, data, now) }))
  const unpaid = states.filter((x) => x.s.status === 'overdue' || x.s.status === 'pending' || x.s.status === 'partial')
  const toCheckInv = states.filter((x) => x.s.status === 'to_check').length

  const stat = txs.map((t) => ({ t, s: reconStatus(t, data.matches, now) }))
  const expenseTx = stat.filter((x) => x.t.type === 'expense' && x.s !== 'no_receipt_needed')
  const done = expenseTx.filter((x) => x.s === 'confirmed').length
  const withProposal = expenseTx.filter((x) => x.s === 'proposed' || x.s === 'ambiguous').length

  const bank = data.accounts.filter((a) => a.kind === 'bank' && a.openingBalanceCents !== null)
  const bankBalance = bank.length ? sum(bank.map((a) => a.openingBalanceCents! + sum(txs.filter((t) => t.accountId === a.id).map((t) => t.amountCents)))) : null

  // Série mensuelle (6 derniers mois)
  const months: string[] = []
  for (let i = 5; i >= 0; i--) months.push(monthKey(addMonths(startOfMonth(now), -i)))
  const bankIds = new Set(bank.map((a) => a.id))
  let running: number | null = bank.length ? bankBalance! - sum(txs.filter((t) => bankIds.has(t.accountId ?? '') && monthKey(t.date) > months[months.length - 1]).map((t) => t.amountCents)) : null
  const monthly = months.slice().reverse().map((m) => {
    const mt = txs.filter((t) => monthKey(t.date) === m)
    const bal = running
    if (running !== null) running -= sum(mt.filter((t) => bankIds.has(t.accountId ?? '')).map((t) => t.amountCents))
    const sp = spendOf(mt)
    return { month: m, label: new Date(m + '-01T00:00:00Z').toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' }), income: revenueOf(mt), expenses: sp.expenses + sp.fees, balance: bal }
  }).reverse()

  const catMap = new Map<string, number>()
  for (const t of inP) {
    if (t.type === 'expense' || t.type === 'fee') catMap.set(t.category ?? 'uncategorized', (catMap.get(t.category ?? 'uncategorized') ?? 0) + Math.abs(t.amountCents))
  }
  if (fees > 0) catMap.set('payment_fees', (catMap.get('payment_fees') ?? 0) + fees)
  const byCategory = [...catMap].map(([id, cents]) => ({ id, label: categoryLabel(id), cents })).sort((a, b) => b.cents - a.cents)

  const anomalies = detectAnomalies(data, now).filter((a) => !data.dismissedAnomalies[a.id])
  const missing = stat.filter((x) => x.s === 'missing_receipt').length
  const toReview = stat.filter((x) => x.s === 'to_review' || x.s === 'proposed' || x.s === 'ambiguous').length

  const topActions: Dashboard['topActions'] = []
  const overdue = states.filter((x) => x.s.status === 'overdue')
  if (overdue.length) topActions.push({ id: 'overdue', label: `Relancer ${overdue.length} facture${overdue.length > 1 ? 's' : ''} en retard`, detail: `${(sum(overdue.map((x) => x.s.outstandingCents ?? 0)) / 100).toLocaleString('fr-FR')} € à récupérer`, to: '/app/relances', severity: 'high' })
  const amb = stat.filter((x) => x.s === 'ambiguous').length
  if (amb) topActions.push({ id: 'amb', label: `Trancher ${amb} rapprochement${amb > 1 ? 's' : ''} ambigu${amb > 1 ? 's' : ''}`, detail: 'Plusieurs factures correspondent au même paiement', to: '/app/rapprochements', severity: 'medium' })
  const prop = stat.filter((x) => x.s === 'proposed').length
  if (prop) topActions.push({ id: 'prop', label: `Valider ${prop} rapprochement${prop > 1 ? 's' : ''} proposé${prop > 1 ? 's' : ''}`, detail: 'Un clic suffit pour confirmer', to: '/app/rapprochements', severity: 'medium' })
  if (missing) topActions.push({ id: 'missing', label: `Retrouver ${missing} justificatif${missing > 1 ? 's' : ''} manquant${missing > 1 ? 's' : ''}`, detail: 'Dépenses sans facture associée', to: '/app/rapprochements?tab=manquants', severity: missing >= 5 ? 'high' : 'medium' })
  const docsReview = data.documents.filter((d) => d.status === 'needs_review').length
  if (docsReview) topActions.push({ id: 'docs', label: `Vérifier ${docsReview} document${docsReview > 1 ? 's' : ''} analysé${docsReview > 1 ? 's' : ''}`, detail: 'Informations à confirmer avant validation', to: '/app/documents', severity: 'medium' })
  const dups = anomalies.filter((a) => a.kind.startsWith('duplicate')).length
  if (dups) topActions.push({ id: 'dups', label: `Examiner ${dups} doublon${dups > 1 ? 's' : ''} potentiel${dups > 1 ? 's' : ''}`, detail: 'Factures ou paiements possiblement répétés', to: '/app#anomalies', severity: 'low' })
  if (toCheckInv) topActions.push({ id: 'chk', label: `${toCheckInv} facture${toCheckInv > 1 ? 's' : ''} client à vérifier`, detail: 'Pas assez d\'informations pour dire si elles sont payées', to: '/app/factures-clients', severity: 'low' })

  return {
    hasTransactions: hasTx,
    receivedCents: { value: revenueOf(inP), complete: hasTx, caveat: noTxCaveat },
    spentCents: { value: expenses + fees, complete: hasTx, caveat: noTxCaveat },
    feesCents: fees,
    netCashflowCents: revenueOf(inP) - expenses - fees,
    bankBalanceCents: { value: bankBalance, complete: bankBalance !== null, caveat: bankBalance === null ? 'Renseignez le solde d\'ouverture dans Paramètres' : undefined },
    unpaidCents: { value: sum(unpaid.map((x) => x.s.outstandingCents ?? 0)), complete: toCheckInv === 0 && hasTx, caveat: toCheckInv ? `${toCheckInv} facture(s) à vérifier non incluses` : hasTx ? undefined : 'Aucun relevé importé' },
    unpaidCount: unpaid.length,
    overdueCount: overdue.length,
    missingReceipts: missing,
    toReview,
    reconciliationRate: { value: expenseTx.length ? Math.round((done / expenseTx.length) * 100) : null, complete: expenseTx.length > 0, caveat: withProposal ? `${withProposal} proposition(s) en attente` : undefined },
    monthly, byCategory, anomalies,
    topActions: topActions.sort((a, b) => ({ high: 0, medium: 1, low: 2 })[a.severity] - ({ high: 0, medium: 1, low: 2 })[b.severity]),
  }
}

/** Résumé en langage naturel construit à partir de chiffres réels (aucun modèle de langage requis). */
export function buildSummary(d: Dashboard, periodLabel: string): string {
  if (!d.hasTransactions) return 'Importez un relevé bancaire pour que je puisse calculer vos recettes, vos dépenses et retrouver vos justificatifs.'
  const eur = (c: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(c / 100)
  const parts = [`${periodLabel} : ${eur(d.receivedCents.value)} encaissés pour ${eur(d.spentCents.value)} de dépenses.`]
  if (d.missingReceipts) parts.push(`${d.missingReceipts} justificatif${d.missingReceipts > 1 ? 's sont manquants' : ' est manquant'}.`)
  if (d.overdueCount) parts.push(`${d.overdueCount} client${d.overdueCount > 1 ? 's ont dépassé leur' : ' a dépassé sa'} date de paiement.`)
  const dup = d.anomalies.find((a) => a.kind === 'duplicate_payment' || a.kind === 'duplicate_import')
  if (dup) parts.push('Un paiement potentiellement en double a été détecté.')
  const sub = d.anomalies.filter((a) => a.kind === 'recurring_subscription').length
  if (sub) parts.push(`${sub} abonnement${sub > 1 ? 's' : ''} récurrent${sub > 1 ? 's' : ''} identifié${sub > 1 ? 's' : ''}.`)
  return parts.join(' ')
}
