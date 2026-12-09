import type { AppData, Invoice, Transaction } from './types.ts'
import { addDays, diffDays, monthKey } from './dates.ts'
import { categoryLabel, getCategory } from './categories.ts'
import { formatMoney } from './money.ts'
import { invoiceState, reconStatus } from './derive.ts'
import { cleanLabel, hashString, normalizeName } from './text.ts'

export type AnomalyKind =
  | 'duplicate_invoice' | 'duplicate_import' | 'duplicate_payment' | 'amount_inconsistent' | 'vat_calc_error'
  | 'invoice_without_payment' | 'missing_receipt' | 'recurring_subscription' | 'expense_spike'
export type Severity = 'high' | 'medium' | 'low' | 'info'

export interface Anomaly {
  id: string
  kind: AnomalyKind
  severity: Severity
  title: string
  what: string // ce qui a été détecté
  why: string // pourquoi vérifier
  action: string // quoi faire
  link: string
  refs: { kind: 'transaction' | 'invoice' | 'document'; id: string }[]
}

const mk = (kind: AnomalyKind, key: string, a: Omit<Anomaly, 'id' | 'kind'>): Anomaly => ({ id: `an_${kind}_${hashString(key)}`, kind, ...a })
const fm = (c: number | null, cur = 'EUR') => formatMoney(c, cur)

export function detectAnomalies(data: AppData, now: string): Anomaly[] {
  const out: Anomaly[] = []
  const { invoices, transactions, matches } = data
  const live = invoices.filter((i) => !i.cancelled)

  // 1. Factures en double
  const seen = new Map<string, Invoice>()
  for (const inv of live) {
    const keys = [
      inv.number ? `n|${inv.direction}|${normalizeName(inv.partyName)}|${inv.number.toLowerCase()}` : null,
      inv.issueDate && inv.totalTtcCents !== null ? `a|${inv.direction}|${normalizeName(inv.partyName)}|${inv.issueDate}|${inv.totalTtcCents}` : null,
    ].filter(Boolean) as string[]
    let dup: Invoice | undefined
    for (const k of keys) { dup = seen.get(k) ?? dup; seen.set(k, seen.get(k) ?? inv) }
    if (dup && dup.id !== inv.id) {
      out.push(mk('duplicate_invoice', [dup.id, inv.id].sort().join(), {
        severity: 'medium', title: `Facture possiblement en double — ${inv.partyName}`,
        what: `Deux factures de « ${inv.partyName} » ont le même ${inv.number && dup.number === inv.number ? `numéro (${inv.number})` : 'montant et la même date'} : ${fm(inv.totalTtcCents, inv.currency)}.`,
        why: 'Une facture importée deux fois fausserait vos dépenses, votre TVA déductible et vos rapprochements.',
        action: 'Ouvrez les deux documents et supprimez celui qui est en trop.', link: '/app/documents', refs: [{ kind: 'invoice', id: dup.id }, { kind: 'invoice', id: inv.id }],
      }))
    }
  }

  // 2. Transactions importées plusieurs fois (même clé de contenu mais sources de fichiers différents)
  const byContent = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const k = `${t.source}|${t.date}|${t.amountCents}|${t.label.toLowerCase().replace(/\s+/g, ' ')}`
    byContent.set(k, [...(byContent.get(k) ?? []), t])
  }
  for (const [k, group] of byContent) {
    if (group.length < 2) continue
    const batches = new Set(group.map((g) => g.batchId))
    const refs = group.map((g) => g.externalRef).filter(Boolean)
    if (refs.length === group.length && new Set(refs).size === group.length) continue // références distinctes : vraies opérations distinctes
    if (batches.size > 1) {
      out.push(mk('duplicate_import', k, {
        severity: 'medium', title: 'Transaction importée plusieurs fois',
        what: `« ${group[0].label} » du ${group[0].date} (${fm(group[0].amountCents)}) apparaît ${group.length} fois, issue de fichiers différents.`,
        why: 'Un doublon d\'import double vos recettes ou vos dépenses.', action: 'Supprimez la ligne en trop dans la page Transactions.',
        link: '/app/transactions', refs: group.map((g) => ({ kind: 'transaction' as const, id: g.id })),
      }))
    } else {
      out.push(mk('duplicate_payment', k, {
        severity: 'medium', title: `Paiement peut-être en double — ${group[0].label}`,
        what: `Deux opérations identiques le ${group[0].date} : « ${group[0].label} », ${fm(group[0].amountCents)}.`,
        why: 'Ce peut être un double débit (à réclamer) ou deux achats réels.',
        action: 'Vérifiez sur votre relevé ; en cas de double débit, contactez le fournisseur.', link: '/app/transactions',
        refs: group.map((g) => ({ kind: 'transaction' as const, id: g.id })),
      }))
    }
  }
  // 2b. Paiements proches (≤3 jours), même montant, même tiers, libellés différents
  const exp = transactions.filter((t) => t.type === 'expense').sort((a, b) => a.date.localeCompare(b.date))
  for (let i = 0; i < exp.length; i++) for (let j = i + 1; j < exp.length; j++) {
    const a = exp[i]; const b = exp[j]
    if (diffDays(b.date, a.date) > 3) break
    if (a.amountCents === b.amountCents && a.dedupeKey !== b.dedupeKey && normalizeName(a.label) && normalizeName(a.label) === normalizeName(b.label) && a.label.toLowerCase() !== b.label.toLowerCase()) {
      out.push(mk('duplicate_payment', [a.id, b.id].sort().join(), {
        severity: 'low', title: `Deux paiements proches — ${a.label}`, what: `Deux paiements de ${fm(-a.amountCents)} à « ${normalizeName(a.label)} » à moins de 3 jours d'écart.`,
        why: 'Peut être un double prélèvement.', action: 'Vérifiez qu\'il s\'agit bien de deux achats distincts.', link: '/app/transactions',
        refs: [a, b].map((x) => ({ kind: 'transaction' as const, id: x.id })),
      }))
    }
  }

  // 3. Montants incohérents / TVA
  for (const inv of live) {
    if (inv.totalHtCents !== null && inv.vatCents !== null && inv.totalTtcCents !== null && Math.abs(inv.totalHtCents + inv.vatCents - inv.totalTtcCents) > 2) {
      out.push(mk('amount_inconsistent', inv.id, {
        severity: 'high', title: `Montants incohérents — ${inv.partyName}${inv.number ? ` (${inv.number})` : ''}`,
        what: `HT ${fm(inv.totalHtCents, inv.currency)} + TVA ${fm(inv.vatCents, inv.currency)} ≠ TTC ${fm(inv.totalTtcCents, inv.currency)}.`,
        why: 'Une des trois valeurs est probablement mal lue ou mal saisie ; cela fausserait la TVA estimée.',
        action: 'Comparez avec le document original et corrigez la valeur erronée.', link: '/app/documents', refs: [{ kind: 'invoice', id: inv.id }],
      }))
    } else if (inv.vatBreakdown.length === 0 && inv.totalHtCents && inv.vatCents !== null) {
      const rate = (inv.vatCents / inv.totalHtCents) * 100
      const known = [0, 2.1, 5.5, 8.5, 10, 20, 19, 21, 7, 6, 9, 13, 23, 25]
      if (!known.some((k) => Math.abs(k - rate) < 0.35)) {
        out.push(mk('vat_calc_error', inv.id, {
          severity: 'medium', title: `Taux de TVA inhabituel — ${inv.partyName}`,
          what: `La TVA représente ${rate.toFixed(1)} % du HT, ce qui ne correspond à aucun taux courant.`,
          why: 'Erreur de calcul, de lecture ou taux multiples non détaillés.', action: 'Vérifiez le détail de la TVA sur le document.', link: '/app/documents',
          refs: [{ kind: 'invoice', id: inv.id }],
        }))
      }
    }
  }

  // 4. Factures sans paiement identifié
  for (const inv of live) {
    const st = invoiceState(inv, data, now)
    if (st.status === 'overdue' && inv.direction === 'sale') {
      out.push(mk('invoice_without_payment', `sale-${inv.id}`, {
        severity: st.daysLate > 30 ? 'high' : 'medium', title: `${inv.partyName} n'a pas payé ${inv.number ?? 'sa facture'}`,
        what: `Facture de ${fm(inv.totalTtcCents, inv.currency)} échue depuis ${st.daysLate} jours ; reste dû : ${fm(st.outstandingCents, inv.currency)}.`,
        why: 'Aucun encaissement correspondant n\'a été trouvé dans les relevés importés.', action: 'Préparez une relance.', link: '/app/relances', refs: [{ kind: 'invoice', id: inv.id }],
      }))
    }
    if (inv.direction === 'purchase' && st.status === 'overdue' && st.paidCents === 0) {
      out.push(mk('invoice_without_payment', `purchase-${inv.id}`, {
        severity: 'low', title: `Facture fournisseur sans paiement identifié — ${inv.partyName}`,
        what: `Facture de ${fm(inv.totalTtcCents, inv.currency)} (${inv.number ?? 'sans numéro'}) sans débit correspondant.`,
        why: 'Elle est peut-être payée par un autre moyen (carte personnelle, autre compte) ou pas encore réglée.', action: 'Vérifiez son règlement ou importez le relevé manquant.', link: '/app/rapprochements',
        refs: [{ kind: 'invoice', id: inv.id }],
      }))
    }
  }

  // 5. Dépenses sans justificatif (regroupées)
  const missing = transactions.filter((t) => reconStatus(t, matches, now) === 'missing_receipt')
  if (missing.length) {
    const total = missing.reduce((a, t) => a + Math.abs(t.amountCents), 0)
    out.push(mk('missing_receipt', 'missing', {
      severity: missing.length >= 5 ? 'high' : 'medium', title: `${missing.length} justificatif${missing.length > 1 ? 's' : ''} manquant${missing.length > 1 ? 's' : ''}`,
      what: `${missing.length} dépense${missing.length > 1 ? 's' : ''} (${fm(total)}) sans facture retrouvée.`,
      why: 'Sans justificatif, ces dépenses et leur TVA ne pourront pas être justifiées auprès de votre comptable.', action: 'Ajoutez les factures ou marquez les opérations qui n\'en nécessitent pas.',
      link: '/app/rapprochements?tab=manquants', refs: missing.slice(0, 50).map((t) => ({ kind: 'transaction' as const, id: t.id })),
    }))
  }

  // 6. Abonnements récurrents
  for (const s of detectSubscriptions(transactions)) {
    out.push(mk('recurring_subscription', s.key, {
      severity: 'info', title: `Abonnement détecté — ${s.name}`,
      what: `${s.count} prélèvements d'environ ${fm(s.amountCents)} ${s.cadence === 'monthly' ? 'par mois' : 'par an'}, dernier le ${s.lastDate}.`,
      why: 'Les abonnements s\'accumulent facilement ; ce sont des dépenses récurrentes à surveiller.', action: 'Vérifiez qu\'il est toujours utile et que chaque mois a sa facture.', link: '/app/transactions',
      refs: s.txIds.map((id) => ({ kind: 'transaction' as const, id })),
    }))
  }

  // 7. Hausse inhabituelle des dépenses (mois en cours vs moyenne des 3 mois précédents, par catégorie)
  const cur = monthKey(now)
  const prev = [1, 2, 3].map((n) => monthKey(addDays(`${cur}-01`, -n * 28)))
  const uniquePrev = [...new Set(prev)].filter((m) => m !== cur)
  const byCat = new Map<string, Map<string, number>>()
  for (const t of transactions) {
    if (t.type !== 'expense') continue
    const c = t.category ?? 'uncategorized'
    const mk2 = monthKey(t.date)
    byCat.set(c, byCat.get(c) ?? new Map())
    byCat.get(c)!.set(mk2, (byCat.get(c)!.get(mk2) ?? 0) + Math.abs(t.amountCents))
  }
  for (const [cat, months] of byCat) {
    const prevVals = uniquePrev.map((m) => months.get(m) ?? 0)
    const nonZero = prevVals.filter((v) => v > 0)
    if (nonZero.length < 2) continue
    const avg = nonZero.reduce((a, b) => a + b, 0) / nonZero.length
    const now$ = months.get(cur) ?? 0
    if (now$ > avg * 1.5 && now$ - avg > 10_000) {
      out.push(mk('expense_spike', `${cat}-${cur}`, {
        severity: 'low', title: `Hausse inhabituelle — ${categoryLabel(cat)}`,
        what: `${fm(now$)} ce mois-ci contre ${fm(Math.round(avg))} en moyenne les mois précédents (+${Math.round(((now$ - avg) / avg) * 100)} %).`,
        why: 'Une dépense exceptionnelle, un doublon ou un nouvel abonnement peuvent l\'expliquer.', action: 'Consultez les transactions de cette catégorie.', link: '/app/transactions',
        refs: [],
      }))
    }
  }

  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}

export interface Subscription { key: string; name: string; amountCents: number; cadence: 'monthly' | 'yearly'; count: number; lastDate: string; txIds: string[] }

export function detectSubscriptions(transactions: Transaction[]): Subscription[] {
  const groups = new Map<string, Transaction[]>()
  for (const t of transactions) {
    if (t.type !== 'expense') continue
    const k = normalizeName(t.label)
    if (!k) continue
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  const subs: Subscription[] = []
  for (const [k, ts] of groups) {
    if (ts.length < 3) continue
    const sorted = [...ts].sort((a, b) => a.date.localeCompare(b.date))
    const amounts = sorted.map((t) => Math.abs(t.amountCents))
    const med = [...amounts].sort((a, b) => a - b)[Math.floor(amounts.length / 2)]
    const similar = sorted.filter((t) => Math.abs(Math.abs(t.amountCents) - med) <= med * 0.15)
    if (similar.length < 3) continue
    const gaps = similar.slice(1).map((t, i) => diffDays(t.date, similar[i].date))
    const monthly = gaps.every((g) => g >= 26 && g <= 35)
    if (!monthly) continue
    subs.push({ key: k, name: cleanLabel(similar[0].label), amountCents: med, cadence: 'monthly', count: similar.length, lastDate: similar[similar.length - 1].date, txIds: similar.map((t) => t.id) })
  }
  return subs.sort((a, b) => b.amountCents - a.amountCents)
}

export const categoryNeedsReceipt = (cat: string | null) => getCategory(cat).needsReceipt
