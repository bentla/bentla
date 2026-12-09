import type { Allocation, Invoice, Match, MatchConfig, Transaction } from './types.ts'
import { DEFAULT_MATCH_CONFIG } from './types.ts'
import { diffDays } from './dates.ts'
import { containsReference, nameSimilarity, stableUuid, uid } from './text.ts'
import { paidCents } from './derive.ts'

/**
 * Moteur de rapprochement DÉTERMINISTE. L'IA n'intervient jamais dans le score.
 * Règles :
 *  - le montant doit correspondre (exact, partiel avec indice fort, ou combinaison de factures du même tiers) ;
 *  - la similarité de nom ne suffit JAMAIS à elle seule (pas de candidat sans montant cohérent) ;
 *  - seule une correspondance unique, au score très élevé et sans paiement partiel est confirmée automatiquement ;
 *  - tout le reste est proposé ou signalé comme ambigu et doit être validé par l'utilisateur.
 */

interface Candidate {
  tx: Transaction
  invoice: Invoice
  allocations: Allocation[]
  score: number
  reasons: string[]
  kind: 'exact' | 'partial' | 'multi' | 'refund'
  hasRef: boolean
}

const eligibleTx = (t: Transaction) => (t.type === 'sale' || t.type === 'expense' || t.type === 'refund') && t.amountCents !== 0

function scoreDate(tx: Transaction, inv: Invoice, cfg: MatchConfig): { pts: number; note: string | null; inWindow: boolean } {
  const ref = inv.issueDate ?? inv.dueDate
  if (!ref) return { pts: 0, note: null, inWindow: true }
  const delta = diffDays(tx.date, ref) // >0 : paiement après la facture
  const dueDelta = inv.dueDate ? diffDays(tx.date, inv.dueDate) : null
  if (delta < -cfg.dateWindowBeforeDays || delta > cfg.dateWindowAfterDays) return { pts: 0, note: null, inWindow: false }
  const near = (delta >= -3 && delta <= 35) || (dueDelta !== null && Math.abs(dueDelta) <= 7)
  return { pts: near ? cfg.weights.date : Math.round(cfg.weights.date / 2), note: `Date cohérente (${delta >= 0 ? '+' : ''}${delta} j après la facture)`, inWindow: true }
}

/**
 * Convention : une allocation est exprimée « côté facture ». Positive = paiement vers la facture,
 * négative = remboursement. `remaining` est le solde restant en valeur absolue.
 */
function buildCandidate(tx: Transaction, inv: Invoice, cfg: MatchConfig, remaining: number, paidAbs: number): Candidate | null {
  if (inv.cancelled || inv.totalTtcCents === null || inv.totalTtcCents === 0) return null
  if (inv.currency !== tx.currency) return null // écarts de change : rapprochement manuel uniquement
  const w = cfg.weights
  const sign = inv.direction === 'sale' ? 1 : -1
  const invSign = Math.sign(inv.totalTtcCents)
  const toward = tx.amountCents * sign * invSign // >0 : va dans le sens du paiement de la facture
  const txAbs = Math.abs(tx.amountCents)
  const txText = `${tx.label} ${tx.externalRef ?? ''}`
  const hasRef = containsReference(txText, inv.number) || containsReference(txText, inv.paymentReference)
  const sim = nameSimilarity(tx.label, inv.partyName)
  const reasons: string[] = []

  let kind: Candidate['kind']
  let amountPts: number
  if (toward > 0 && txAbs === remaining) {
    kind = 'exact'; amountPts = w.amount; reasons.push(remaining === Math.abs(inv.totalTtcCents) ? 'Montant identique à la facture' : 'Montant identique au solde restant dû')
  } else if (toward > 0 && txAbs < remaining && (hasRef || (inv.direction === 'sale' && sim >= 0.8))) {
    // Un paiement partiel n'est proposé que sur un indice fort : numéro de facture, ou acompte d'un client au nom très proche.
    kind = 'partial'; amountPts = Math.round(w.amount * 0.6)
    reasons.push(`Paiement partiel : ${(txAbs / 100).toFixed(2)} € sur un solde de ${(remaining / 100).toFixed(2)} €`)
  } else if (toward < 0 && tx.type === 'refund' && txAbs <= paidAbs && (hasRef || sim >= 0.6)) {
    kind = 'refund'; amountPts = Math.round(w.amount * 0.7); reasons.push('Remboursement d\'un montant déjà réglé')
  } else {
    return null // pas de montant cohérent → pas de candidat, quelle que soit la similarité du nom
  }

  const dt = scoreDate(tx, inv, cfg)
  if (!dt.inWindow && !hasRef) return null
  let score = amountPts + dt.pts
  if (dt.note && dt.pts) reasons.push(dt.note)
  if (sim >= 0.5) { score += Math.round(w.supplier * sim); reasons.push(`Nom proche (« ${inv.partyName} » ≈ « ${tx.label} »)`) }
  if (hasRef) { score += w.reference; reasons.push(`Numéro de facture ${inv.number ?? inv.paymentReference} retrouvé dans le libellé`) }
  score = Math.min(100, score)
  if (kind !== 'exact') score = Math.min(score, cfg.autoConfirmScore - 1) // jamais d'auto-confirmation hors paiement exact
  return { tx, invoice: inv, allocations: [{ invoiceId: inv.id, amountCents: tx.amountCents * sign }], score, reasons, kind, hasRef }
}

function multiInvoiceCandidates(tx: Transaction, open: { inv: Invoice; remaining: number }[], cfg: MatchConfig): Candidate[] {
  // Un paiement qui solde plusieurs factures du même tiers (2 ou 3), montant exact uniquement.
  const same = open.filter((o) => o.remaining > 0).filter((o) => (o.inv.direction === 'sale') === (tx.amountCents > 0) && o.inv.currency === tx.currency && !o.inv.cancelled && (o.inv.totalTtcCents ?? 0) > 0)
  const out: Candidate[] = []
  const target = Math.abs(tx.amountCents)
  const byParty = new Map<string, { inv: Invoice; remaining: number }[]>()
  for (const o of same) {
    const key = o.inv.partyName
    byParty.set(key, [...(byParty.get(key) ?? []), o])
  }
  for (const [, group] of byParty) {
    if (group.length < 2) continue
    const sim = nameSimilarity(tx.label, group[0].inv.partyName)
    const refInvs = group.filter((g) => containsReference(`${tx.label} ${tx.externalRef ?? ''}`, g.inv.number))
    if (sim < 0.6 && refInvs.length < 2) continue
    const combos: { inv: Invoice; remaining: number }[][] = []
    const n = group.length
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (group[i].remaining + group[j].remaining === target) combos.push([group[i], group[j]])
      for (let k = j + 1; k < n && n <= 12; k++) if (group[i].remaining + group[j].remaining + group[k].remaining === target) combos.push([group[i], group[j], group[k]])
    }
    for (const c of combos) {
      const dates = c.map((x) => scoreDate(tx, x.inv, cfg))
      if (dates.some((d) => !d.inWindow)) continue
      const score = Math.min(cfg.autoConfirmScore - 1, cfg.weights.amount + Math.round(cfg.weights.supplier * Math.max(sim, 0.6)) + Math.min(...dates.map((d) => d.pts)))
      out.push({
        tx, invoice: c[0].inv, kind: 'multi', hasRef: false, score,
        allocations: c.map((x) => ({ invoiceId: x.inv.id, amountCents: x.remaining })),
        reasons: [`Un seul paiement pour ${c.length} factures de « ${c[0].inv.partyName} » (${c.map((x) => x.inv.number ?? '?').join(', ')})`],
      })
    }
  }
  return out
}

export interface MatchRun { matches: Match[]; stats: { confirmed: number; proposed: number; ambiguous: number; unmatched: number } }

/**
 * Calcule les rapprochements pour les transactions non encore décidées par l'utilisateur.
 * Les correspondances confirmées/rejetées existantes sont conservées telles quelles.
 */
export function runMatching(
  transactions: Transaction[], invoices: Invoice[], existing: Match[], config: MatchConfig = DEFAULT_MATCH_CONFIG, now = new Date().toISOString(),
): MatchRun {
  const keep = existing.filter((m) => m.status === 'confirmed' || m.status === 'rejected' || m.origin === 'user')
  const decidedTx = new Set(keep.filter((m) => m.status === 'confirmed').map((m) => m.transactionId))
  const rejected = new Set(keep.filter((m) => m.status === 'rejected').map((m) => `${m.transactionId}|${m.allocations.map((a) => a.invoiceId).sort().join(',')}`))

  const paidAbsOf = (inv: Invoice) => paidCents(inv, keep) * Math.sign(inv.totalTtcCents ?? 1)
  const remainingOf = (inv: Invoice) => Math.abs(inv.totalTtcCents ?? 0) - paidAbsOf(inv)

  const txs = transactions.filter((t) => eligibleTx(t) && !decidedTx.has(t.id)).sort((a, b) => a.date.localeCompare(b.date))
  const claimed = new Map<string, number>() // factures déjà « promises » à une transaction en meilleure position
  const proposals: Match[] = []

  type Pending = { tx: Transaction; cands: Candidate[] }
  const pendings: Pending[] = []
  for (const tx of txs) {
    const open = invoices.filter((i) => !i.cancelled && i.totalTtcCents !== null).map((inv) => ({ inv, remaining: remainingOf(inv) })).filter((o) => o.remaining > 0 || paidAbsOf(o.inv) > 0)
    const cands: Candidate[] = []
    for (const o of open) {
      const c = buildCandidate(tx, o.inv, config, o.remaining, paidAbsOf(o.inv))
      if (c && c.score >= config.proposeScore && !rejected.has(`${tx.id}|${o.inv.id}`)) cands.push(c)
    }
    if (!cands.some((c) => c.kind === 'exact')) {
      for (const c of multiInvoiceCandidates(tx, open, config)) if (c.score >= config.proposeScore - 10 && !rejected.has(`${tx.id}|${c.allocations.map((a) => a.invoiceId).sort().join(',')}`)) cands.push(c)
    }
    if (cands.length) pendings.push({ tx, cands: cands.sort((a, b) => b.score - a.score) })
  }

  // Priorité aux meilleurs scores ; une facture ne peut être promise qu'à une seule transaction (sinon : paiement en double potentiel).
  pendings.sort((a, b) => b.cands[0].score - a.cands[0].score || a.tx.date.localeCompare(b.tx.date))
  for (const p of pendings) {
    const avail = p.cands.filter((c) => c.allocations.every((a) => !(claimed.get(a.invoiceId) ?? 0)))
    if (!avail.length) continue
    const top = avail[0]
    const rivals = avail.filter((c) => c !== top && top.score - c.score < config.ambiguityGap && c.kind !== 'multi' && top.kind !== 'multi')
    const mk = (c: Candidate, status: Match['status']): Match => ({
      id: stableUuid(`${c.tx.id}|${c.allocations.map((a) => a.invoiceId).join(',')}|${status === 'ambiguous' ? 'amb' : 'ok'}`), transactionId: c.tx.id, status, score: c.score, reasons: c.reasons, allocations: c.allocations, origin: 'auto', createdAt: now, decidedAt: status === 'confirmed' ? now : null,
    })
    if (rivals.length) {
      for (const c of [top, ...rivals]) proposals.push(mk(c, 'ambiguous'))
      continue // les factures concurrentes ne sont pas « claim » : l'utilisateur tranche
    }
    const confirm = top.score >= config.autoConfirmScore && top.kind === 'exact' && top.hasRef
    proposals.push(mk(top, confirm ? 'confirmed' : 'proposed'))
    for (const a of top.allocations) claimed.set(a.invoiceId, (claimed.get(a.invoiceId) ?? 0) + 1)
  }

  const matches = [...keep, ...proposals]
  const stats = {
    confirmed: matches.filter((m) => m.status === 'confirmed').length,
    proposed: proposals.filter((m) => m.status === 'proposed').length,
    ambiguous: new Set(proposals.filter((m) => m.status === 'ambiguous').map((m) => m.transactionId)).size,
    unmatched: txs.length - new Set(proposals.map((m) => m.transactionId)).size,
  }
  return { matches, stats }
}

// ─── Actions utilisateur (retournent le nouvel état des correspondances) ─────────
export function confirmMatch(matches: Match[], matchId: string, now: string): Match[] {
  const target = matches.find((m) => m.id === matchId)
  if (!target) return matches
  return matches.map((m) => {
    if (m.id === matchId) return { ...m, status: 'confirmed', origin: 'user', decidedAt: now }
    if (m.transactionId === target.transactionId && (m.status === 'ambiguous' || m.status === 'proposed')) return { ...m, status: 'rejected', decidedAt: now }
    // une facture ne peut pas être confirmée deux fois pour la même part : on retire les propositions concurrentes sur les mêmes factures
    if ((m.status === 'proposed' || m.status === 'ambiguous') && m.allocations.some((a) => target.allocations.some((b) => b.invoiceId === a.invoiceId)) && m.transactionId !== target.transactionId) return { ...m, status: 'rejected', decidedAt: now }
    return m
  })
}
export const rejectMatch = (matches: Match[], matchId: string, now: string): Match[] =>
  matches.map((m) => (m.id === matchId ? { ...m, status: 'rejected', decidedAt: now } : m))

export function manualMatch(matches: Match[], tx: Transaction, invoice: Invoice, now: string, amountCents?: number): Match[] {
  const sign = invoice.direction === 'sale' ? 1 : -1
  const cleaned = matches.map((m) => (m.transactionId === tx.id && (m.status === 'proposed' || m.status === 'ambiguous') ? { ...m, status: 'rejected' as const, decidedAt: now } : m))
  return [...cleaned, {
    id: uid('mt'), transactionId: tx.id, status: 'confirmed', score: 100, origin: 'user', createdAt: now, decidedAt: now,
    reasons: ['Association manuelle par l\'utilisateur'],
    allocations: [{ invoiceId: invoice.id, amountCents: amountCents ?? tx.amountCents * sign }],
  }]
}
export const unmatch = (matches: Match[], matchId: string, now: string): Match[] => rejectMatch(matches, matchId, now)
