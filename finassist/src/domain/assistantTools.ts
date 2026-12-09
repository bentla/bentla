import type { AppData, AssistantAction, SourceRef } from './types.ts'
import { inPeriod, resolvePeriod, type PeriodKey } from './dates.ts'
import { formatMoney } from './money.ts'
import { buildDashboard, revenueOf, spendOf } from './kpis.ts'
import { detectSubscriptions } from './anomalies.ts'
import { estimateContributions, estimateVat, featuresFor } from './tax.ts'
import { invoiceState, reconStatus } from './derive.ts'
import { draftReminder, suggestLevel } from './reminders.ts'
import { categoryLabel } from './categories.ts'
import { normalizeName, nameSimilarity } from './text.ts'

/**
 * Outils DÉTERMINISTES utilisés par l'assistant (en local pour la démo, côté Edge Function en production).
 * Ils renvoient des chiffres calculés + les sources justificatives. Aucune écriture : un brouillon est un texte, rien n'est envoyé.
 */
export interface ToolResult { text: string; sources: SourceRef[]; actions: AssistantAction[]; draft?: { subject?: string; body: string }; data?: unknown }

const eur = (c: number, cur = 'EUR') => formatMoney(c, cur)
const src = (kind: SourceRef['kind'], id: string, label: string): SourceRef => ({ kind, id, label })

export function toolIncome(data: AppData, now: string, key: PeriodKey = 'this_month'): ToolResult {
  const p = resolvePeriod(key, now)
  const txs = data.transactions.filter((t) => inPeriod(t.date, p) && (t.type === 'sale' || t.type === 'refund'))
  if (!data.transactions.length) return { text: 'Je n\'ai aucune transaction importée : impossible de calculer vos encaissements. Importez un relevé bancaire ou un export Stripe/PayPal.', sources: [], actions: [{ label: 'Importer des transactions', to: '/app/transactions' }] }
  const total = revenueOf(txs)
  const refunds = txs.filter((t) => t.type === 'refund').reduce((a, t) => a + Math.abs(t.amountCents), 0)
  return {
    text: `${p.label} : vous avez encaissé ${eur(total)}${refunds ? ` (remboursements déduits : ${eur(refunds)})` : ''}, sur ${txs.length} opération${txs.length > 1 ? 's' : ''}. Les versements Stripe/PayPal et les transferts internes ne sont pas comptés.`,
    sources: txs.slice(0, 8).map((t) => src('transaction', t.id, `${t.date} · ${t.label} · ${eur(t.amountCents)}`)), actions: [{ label: 'Voir les transactions', to: '/app/transactions' }],
  }
}

export function toolExpenses(data: AppData, now: string, key: PeriodKey = 'this_month'): ToolResult {
  const p = resolvePeriod(key, now)
  const inP = data.transactions.filter((t) => inPeriod(t.date, p))
  const s = spendOf(inP)
  const d = buildDashboard(data, p, now)
  const top = d.byCategory.slice(0, 3).map((c) => `${c.label} (${eur(c.cents)})`).join(', ')
  return { text: `${p.label} : ${eur(s.expenses + s.fees)} de dépenses${s.fees ? ` dont ${eur(s.fees)} de frais de paiement` : ''}.${top ? ` Principaux postes : ${top}.` : ''}`, sources: inP.filter((t) => t.type === 'expense').slice(0, 8).map((t) => src('transaction', t.id, `${t.date} · ${t.label} · ${eur(t.amountCents)}`)), actions: [{ label: 'Voir les dépenses', to: '/app/transactions' }] }
}

export function toolUnpaid(data: AppData, now: string): ToolResult {
  const rows = data.invoices.filter((i) => i.direction === 'sale').map((i) => ({ i, s: invoiceState(i, data, now) })).filter((x) => x.s.status === 'overdue' || x.s.status === 'partial' || x.s.status === 'pending')
  const overdue = rows.filter((x) => x.s.status === 'overdue')
  const toCheck = data.invoices.filter((i) => i.direction === 'sale' && invoiceState(i, data, now).status === 'to_check')
  if (!rows.length && !toCheck.length) return { text: 'Aucune facture client en attente de paiement d\'après les données importées.', sources: [], actions: [] }
  const lines = overdue.map((x) => `• ${x.i.partyName} — ${x.i.number ?? 'facture'} : ${eur(x.s.outstandingCents ?? 0)} (${x.s.daysLate} j de retard)`)
  const total = rows.reduce((a, x) => a + (x.s.outstandingCents ?? 0), 0)
  return {
    text: `Vos clients vous doivent ${eur(total)} au total.${overdue.length ? `\n${overdue.length} facture${overdue.length > 1 ? 's sont' : ' est'} en retard :\n${lines.join('\n')}` : '\nAucune n\'est en retard.'}${toCheck.length ? `\n${toCheck.length} facture(s) à vérifier : je n'ai pas assez d'informations pour dire si elles sont payées.` : ''}`,
    sources: [...overdue, ...rows.filter((x) => x.s.status !== 'overdue')].slice(0, 8).map((x) => src('invoice', x.i.id, `${x.i.partyName} · ${x.i.number ?? ''} · ${eur(x.s.outstandingCents ?? 0)}`)),
    actions: [{ label: 'Préparer des relances', to: '/app/relances' }],
  }
}

export function toolMissingReceipts(data: AppData, now: string): ToolResult {
  const miss = data.transactions.filter((t) => reconStatus(t, data.matches, now) === 'missing_receipt').sort((a, b) => b.date.localeCompare(a.date))
  if (!miss.length) return { text: 'Aucun justificatif manquant : chaque dépense est rapprochée d\'une facture ou marquée comme n\'en nécessitant pas.', sources: [], actions: [] }
  const total = miss.reduce((a, t) => a + Math.abs(t.amountCents), 0)
  return {
    text: `${miss.length} dépense${miss.length > 1 ? 's' : ''} sans justificatif (${eur(total)}) :\n${miss.slice(0, 6).map((t) => `• ${t.date} — ${t.label} : ${eur(-t.amountCents)}`).join('\n')}${miss.length > 6 ? `\n… et ${miss.length - 6} autres.` : ''}`,
    sources: miss.slice(0, 8).map((t) => src('transaction', t.id, `${t.date} · ${t.label} · ${eur(t.amountCents)}`)), actions: [{ label: 'Voir les justificatifs manquants', to: '/app/rapprochements?tab=manquants' }],
  }
}

export function toolSubscriptions(data: AppData): ToolResult {
  const subs = detectSubscriptions(data.transactions)
  if (!subs.length) return { text: 'Je n\'ai pas détecté d\'abonnement récurrent (il faut au moins 3 prélèvements mensuels similaires).', sources: [], actions: [] }
  const monthly = subs.reduce((a, s) => a + s.amountCents, 0)
  return { text: `${subs.length} abonnement${subs.length > 1 ? 's' : ''} détecté${subs.length > 1 ? 's' : ''}, environ ${eur(monthly)} par mois :\n${subs.map((s) => `• ${s.name} : ~${eur(s.amountCents)}/mois (${s.count} prélèvements)`).join('\n')}`, sources: subs.flatMap((s) => s.txIds.slice(-1).map((id) => src('transaction', id, `${s.name} · ${eur(s.amountCents)}`))), actions: [] }
}

export function toolExpenseChange(data: AppData, now: string): ToolResult {
  const cur = resolvePeriod('this_month', now); const prev = resolvePeriod('last_month', now)
  const calc = (p: typeof cur) => {
    const m = new Map<string, number>()
    for (const t of data.transactions) if (inPeriod(t.date, p) && (t.type === 'expense' || t.type === 'fee')) m.set(t.category ?? 'uncategorized', (m.get(t.category ?? 'uncategorized') ?? 0) + Math.abs(t.amountCents))
    return m
  }
  const a = calc(cur); const b = calc(prev)
  const totA = [...a.values()].reduce((x, y) => x + y, 0); const totB = [...b.values()].reduce((x, y) => x + y, 0)
  if (!totB) return { text: `Pas de dépenses le mois dernier pour comparer. Ce mois-ci : ${eur(totA)}.`, sources: [], actions: [] }
  const diffs = [...new Set([...a.keys(), ...b.keys()])].map((k) => ({ k, d: (a.get(k) ?? 0) - (b.get(k) ?? 0) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 3)
  const pct = Math.round(((totA - totB) / totB) * 100)
  return { text: `Vos dépenses ${totA >= totB ? 'augmentent' : 'diminuent'} de ${Math.abs(pct)} % (${eur(totB)} → ${eur(totA)}). Principaux écarts : ${diffs.map((x) => `${categoryLabel(x.k)} (${x.d >= 0 ? '+' : ''}${eur(x.d)})`).join(', ')}.`, sources: [], actions: [{ label: 'Voir les dépenses', to: '/app/transactions' }] }
}

export function toolTax(data: AppData, now: string): ToolResult {
  const f = featuresFor(data.company)
  const p = resolvePeriod('quarter', now)
  const parts: string[] = []
  if (f.showVat) {
    const v = estimateVat(data, p)
    if (v.available) parts.push(`TVA estimée à reverser ce trimestre : ${eur(v.toPayCents)} (collectée ${eur(v.collectedCents)} − déductible ${eur(v.deductibleCents)}).${v.toVerifyDeductibleCents ? ` ${eur(v.toVerifyDeductibleCents)} de TVA à vérifier avec votre comptable, non déduits.` : ''}`)
    else parts.push(v.reason ?? 'Estimation de TVA indisponible.')
  } else parts.push('Vous n\'êtes pas assujetti à la TVA : rien à reverser à ce titre.')
  const c = estimateContributions(data, p, now)
  if (c.available) parts.push(`Cotisations estimées : ${eur(c.amountCents)} (${c.ratePct} % de ${eur(c.baseCents)} encaissés)${c.needsConfirmation ? ' — taux indicatif, à confirmer' : ''}.`)
  else if (f.showContributions) parts.push(c.reason ?? '')
  parts.push('Ce sont des estimations, pas des déclarations : à vérifier avec votre comptable.')
  return { text: parts.filter(Boolean).join('\n'), sources: [], actions: [{ label: 'Ouvrir TVA et charges', to: '/app/tva-charges' }] }
}

export function toolDraftReminder(data: AppData, now: string, clientQuery: string): ToolResult {
  const sales = data.invoices.filter((i) => i.direction === 'sale' && !i.cancelled)
  const q = clientQuery.trim()
  const scored = sales.map((i) => ({ i, st: invoiceState(i, data, now), sim: q ? nameSimilarity(q, i.partyName) : 0 }))
    .filter((x) => x.st.status === 'overdue' || x.st.status === 'partial' || x.st.status === 'pending')
  const pool = q ? scored.filter((x) => x.sim >= 0.5 || normalizeName(x.i.partyName).includes(normalizeName(q))) : scored.filter((x) => x.st.status === 'overdue')
  const t = pool.sort((a, b) => b.st.daysLate - a.st.daysLate)[0]
  if (!t) return { text: q ? `Je ne trouve pas de facture impayée pour « ${q} ».` : 'Aucune facture en retard à relancer.', sources: [], actions: [] }
  const level = suggestLevel(t.st.daysLate, data.reminders.filter((r) => r.invoiceId === t.i.id))
  const d = draftReminder(t.i, level, data.company, t.st.outstandingCents ?? 0, now)
  return { text: `Voici un brouillon de relance pour ${t.i.partyName} (facture ${t.i.number ?? ''}, ${eur(t.st.outstandingCents ?? 0)}, ${t.st.daysLate} j de retard). Relisez-le : rien n'est envoyé automatiquement.`, sources: [src('invoice', t.i.id, `${t.i.partyName} · ${t.i.number ?? ''}`)], actions: [{ label: 'Ouvrir les relances', to: '/app/relances' }], draft: { subject: d.subject, body: d.body } }
}

export function toolAccountantPack(data: AppData, now: string): ToolResult {
  const d = buildDashboard(data, resolvePeriod('quarter', now), now)
  const unresolved = d.missingReceipts + d.toReview
  return { text: `Votre dossier peut être exporté (ZIP + CSV + PDF). ${unresolved ? `Attention : ${unresolved} élément${unresolved > 1 ? 's' : ''} non résolu${unresolved > 1 ? 's' : ''} (justificatifs manquants ou rapprochements à valider) figureront dans la section « éléments non résolus ».` : 'Aucun élément non résolu.'} Ce n'est pas un FEC réglementaire.`, sources: [], actions: [{ label: 'Préparer le dossier comptable', to: '/app/rapports' }] }
}

// ─── Routeur d'intentions local (sans LLM) ───────────────────────────────────────
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function answerLocally(question: string, data: AppData, now: string): ToolResult {
  const q = norm(question)
  const period: PeriodKey = /mois dernier|precedent/.test(q) ? 'last_month' : /trimestre/.test(q) ? 'quarter' : /annee|an\b|2\d{3}/.test(q) ? 'year' : 'this_month'
  if (/relanc|rappel.*client|ecrire.*client/.test(q)) {
    const m = /\b(?:pour|chez)\s+(?:le client\s+|la soci[ée]t[ée]\s+|l['’]entreprise\s+)?(.+?)\s*[?.!]*$/iu.exec(question.trim())
    const name = m && !/^(ce|cet|cette|mon|ma|le|la)\s+client/i.test(m[1]) ? m[1] : ''
    return toolDraftReminder(data, now, name)
  }
  if (/comptable|dossier|export/.test(q)) return toolAccountantPack(data, now)
  if (/tva|cotisation|charge|echeance|impot|urssaf/.test(q)) return toolTax(data, now)
  if (/abonnement|logiciel|souscri/.test(q)) return toolSubscriptions(data)
  if (/pourquoi.*depens|augment|hausse|evolu/.test(q)) return toolExpenseChange(data, now)
  if (/impay|pas paye|doivent|retard|client/.test(q)) return toolUnpaid(data, now)
  if (/manque|justificatif|facture.*manqu|sans facture/.test(q)) return toolMissingReceipts(data, now)
  if (/depens|achat|frais|sorti/.test(q)) return toolExpenses(data, now, period)
  if (/encaiss|recette|chiffre|revenu|gagn|rentre/.test(q)) return toolIncome(data, now, period)
  return {
    text: 'Je peux répondre sur vos encaissements, vos dépenses, les clients qui n\'ont pas payé, les justificatifs manquants, vos abonnements, votre TVA estimée, préparer une relance ou votre dossier comptable. Essayez l\'un des exemples ci-dessous.',
    sources: [], actions: [],
  }
}

export const SUGGESTED_QUESTIONS = [
  'Combien ai-je encaissé ce mois-ci ?', 'Quels clients ne m\'ont pas payé ?', 'Quelles factures me manquent ?', 'Pourquoi mes dépenses ont-elles augmenté ?',
  'Quels abonnements logiciels ai-je ?', 'Combien dois-je prévoir pour mes prochaines échéances ?', 'Prépare-moi une relance pour ce client', 'Prépare mon dossier pour mon comptable',
]
