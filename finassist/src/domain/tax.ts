import type { AppData, CompanyProfile, Invoice } from './types.ts'
import { getCategory } from './categories.ts'
import { inPeriod, type Period } from './dates.ts'
import { revenueOf } from './kpis.ts'
import { sum } from './money.ts'

// ─── Règles versionnées ─────────────────────────────────────────────────────────
export interface TaxRuleVersion {
  id: string
  country: string
  legalStatuses: string[] | '*'
  taxRegime: string | '*'
  activity: string | '*'
  validFrom: string
  validTo: string | null
  contributionRatePct: number | null
  label: string
  source: string
  /** Vrai : valeur indicative fournie avec le produit, que l'utilisateur doit confirmer ou modifier. */
  needsConfirmation: boolean
}

/**
 * Paramètres indicatifs — PAS des taux universels. Les barèmes évoluent : ces valeurs sont des points de départ
 * à confirmer (ou surcharger dans Paramètres) ; la base de données permet d'ajouter des versions datées sans toucher au code.
 */
export const TAX_RULES: TaxRuleVersion[] = [
  { id: 'fr-micro-vente-2024', country: 'FR', legalStatuses: ['micro_entrepreneur', 'ei'], taxRegime: 'micro', activity: 'vente_marchandises', validFrom: '2024-01-01', validTo: null, contributionRatePct: 12.3, label: 'Micro — vente de marchandises', source: 'Barème URSSAF publié (à confirmer)', needsConfirmation: true },
  { id: 'fr-micro-services-2024', country: 'FR', legalStatuses: ['micro_entrepreneur', 'ei'], taxRegime: 'micro', activity: 'prestation_services', validFrom: '2024-01-01', validTo: null, contributionRatePct: 21.2, label: 'Micro — prestations de services (BIC)', source: 'Barème URSSAF publié (à confirmer)', needsConfirmation: true },
  { id: 'fr-micro-liberal-2024', country: 'FR', legalStatuses: ['micro_entrepreneur', 'ei'], taxRegime: 'micro', activity: 'liberal', validFrom: '2024-01-01', validTo: null, contributionRatePct: 24.6, label: 'Micro — profession libérale (BNC)', source: 'Barème URSSAF publié (à confirmer)', needsConfirmation: true },
  { id: 'fr-micro-artisan-2024', country: 'FR', legalStatuses: ['micro_entrepreneur', 'ei'], taxRegime: 'micro', activity: 'artisan', validFrom: '2024-01-01', validTo: null, contributionRatePct: 21.2, label: 'Micro — artisan (BIC services)', source: 'Barème URSSAF publié (à confirmer)', needsConfirmation: true },
]

export function resolveRule(company: CompanyProfile, onDate: string, rules: TaxRuleVersion[] = TAX_RULES): TaxRuleVersion | null {
  const m = rules.filter((r) =>
    r.country === company.country &&
    (r.legalStatuses === '*' || r.legalStatuses.includes(company.legalStatus)) &&
    (r.taxRegime === '*' || r.taxRegime === company.taxRegime) &&
    (r.activity === '*' || r.activity === company.activity) &&
    r.validFrom <= onDate && (!r.validTo || r.validTo >= onDate))
  return m.sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null
}

// ─── Pertinence des fonctionnalités fiscales ────────────────────────────────────
export interface Features { showVat: boolean; showContributions: boolean; vatLabel: string }
export function featuresFor(c: CompanyProfile | null): Features {
  if (!c) return { showVat: false, showContributions: false, vatLabel: 'Charges' }
  const showVat = c.vatSubject && c.vatRegime !== 'franchise'
  const showContributions = c.country === 'FR' && (c.legalStatus === 'micro_entrepreneur' || c.legalStatus === 'ei')
  return { showVat, showContributions, vatLabel: showVat ? 'TVA et charges' : 'Charges' }
}

// ─── TVA estimative ─────────────────────────────────────────────────────────────
export interface VatDoc { invoiceId: string; label: string; reason: string }
export interface VatEstimate {
  available: boolean
  reason?: string
  basis: 'debits' | 'encaissements'
  collectedCents: number
  deductibleCents: number
  toVerifyDeductibleCents: number
  toPayCents: number
  docsToVerify: VatDoc[]
  notes: string[]
}

function collectedFor(inv: Invoice, p: Period, basis: 'debits' | 'encaissements', data: AppData): number {
  const vat = inv.vatCents ?? 0
  if (!vat) return 0
  if (basis === 'debits') return inPeriod(inv.issueDate, p) ? vat : 0
  // encaissements : la TVA est exigible au prorata des sommes reçues dans la période
  const total = inv.totalTtcCents ?? 0
  if (!total) return 0
  let paidInPeriod = 0
  for (const m of data.matches) {
    if (m.status !== 'confirmed') continue
    const tx = data.transactions.find((t) => t.id === m.transactionId)
    if (!tx || !inPeriod(tx.date, p)) continue
    for (const a of m.allocations) if (a.invoiceId === inv.id) paidInPeriod += a.amountCents
  }
  return Math.round((vat * paidInPeriod) / total)
}

export function estimateVat(data: AppData, period: Period, basisOverride?: 'debits' | 'encaissements'): VatEstimate {
  const c = data.company
  const empty: VatEstimate = { available: false, basis: 'encaissements', collectedCents: 0, deductibleCents: 0, toVerifyDeductibleCents: 0, toPayCents: 0, docsToVerify: [], notes: [] }
  if (!c) return { ...empty, reason: 'Profil non renseigné.' }
  if (!c.vatSubject || c.vatRegime === 'franchise') return { ...empty, reason: 'Vous n\'êtes pas assujetti à la TVA (franchise en base) : aucun calcul de TVA n\'est nécessaire.' }
  if (c.vatRegime === 'unknown' || c.vatRegime === null) return { ...empty, reason: 'Régime de TVA inconnu — à vérifier avec votre comptable.' }
  if (c.country !== 'FR') return { ...empty, reason: 'Estimation indisponible pour ce pays — à vérifier avec votre comptable.' }
  const basis = basisOverride ?? (c.vatBasis === 'unknown' ? 'encaissements' : c.vatBasis)
  const notes: string[] = []
  if (c.vatBasis === 'unknown' && !basisOverride) notes.push('Votre option « débits / encaissements » n\'est pas renseignée : calcul sur les encaissements par défaut. À vérifier.')

  const live = data.invoices.filter((i) => !i.cancelled)
  const sales = live.filter((i) => i.direction === 'sale')
  const purchases = live.filter((i) => i.direction === 'purchase')
  const collected = sum(sales.map((i) => collectedFor(i, period, basis, data)))

  let deductible = 0; let verify = 0
  const docs: VatDoc[] = []
  for (const inv of purchases) {
    if (!inPeriod(inv.issueDate, period) || !inv.vatCents) continue
    const doc = data.documents.find((d) => d.id === inv.documentId)
    const cat = getCategory(inv.category)
    if (doc && doc.status !== 'validated') { verify += inv.vatCents; docs.push({ invoiceId: inv.id, label: `${inv.partyName} — ${inv.number ?? ''}`, reason: 'Document non validé' }); continue }
    if (inv.totalHtCents !== null && inv.totalTtcCents !== null && Math.abs(inv.totalHtCents + inv.vatCents - inv.totalTtcCents) > 2) { verify += inv.vatCents; docs.push({ invoiceId: inv.id, label: `${inv.partyName} — ${inv.number ?? ''}`, reason: 'Montants incohérents' }); continue }
    if (cat.vatDeductible === 'yes') deductible += inv.vatCents
    else { verify += inv.vatCents; docs.push({ invoiceId: inv.id, label: `${inv.partyName} — ${inv.number ?? ''}`, reason: cat.vatDeductible === 'no' ? 'TVA a priori non récupérable pour cette catégorie' : 'Récupération de TVA soumise à conditions' }) }
  }
  if (basis === 'encaissements') notes.push('TVA sur encaissements : seules les ventes rapprochées d\'un paiement confirmé sont comptées. Les rapprochements en attente sont ignorés.')
  notes.push('Estimation indicative : ce n\'est pas une déclaration de TVA. La TVA des factures non validées ou soumises à conditions est exclue.')
  return { available: true, basis, collectedCents: collected, deductibleCents: deductible, toVerifyDeductibleCents: verify, toPayCents: collected - deductible, docsToVerify: docs, notes }
}

// ─── Cotisations estimatives (micro-entrepreneur FR) ────────────────────────────
export interface ContributionEstimate {
  available: boolean
  reason?: string
  baseCents: number
  ratePct: number | null
  amountCents: number
  ruleLabel?: string
  needsConfirmation: boolean
}

export function estimateContributions(data: AppData, period: Period, now: string): ContributionEstimate {
  const c = data.company
  const none = (reason: string): ContributionEstimate => ({ available: false, reason, baseCents: 0, ratePct: null, amountCents: 0, needsConfirmation: false })
  if (!c) return none('Profil non renseigné.')
  if (!featuresFor(c).showContributions) return none('Estimation indisponible pour votre statut — à vérifier avec votre comptable.')
  const override = data.settings.contributionRateOverride
  const rule = resolveRule(c, period.to ?? now)
  const rate = override ?? rule?.contributionRatePct ?? null
  if (rate === null) return none('Aucune règle fiable pour votre activité — à vérifier avec votre comptable.')
  const base = Math.max(0, revenueOf(data.transactions.filter((t) => inPeriod(t.date, period))))
  return {
    available: true, baseCents: base, ratePct: rate, amountCents: Math.round((base * rate) / 100),
    ruleLabel: override !== null ? 'Taux personnalisé (Paramètres)' : rule?.label, needsConfirmation: override === null && !!rule?.needsConfirmation,
  }
}

