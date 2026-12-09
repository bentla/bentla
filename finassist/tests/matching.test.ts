import { describe, expect, it } from 'vitest'
import { runMatching } from '../src/domain/matching.ts'
import { invoiceState, reconStatus } from '../src/domain/derive.ts'
import { nameSimilarity } from '../src/domain/text.ts'
import { data, inv, NOW, tx } from './helpers.ts'
import type { Match } from '../src/domain/types.ts'

const run = (txs: ReturnType<typeof tx>[], invs: ReturnType<typeof inv>[], existing: Match[] = []) => runMatching(txs, invs, existing, undefined, NOW + 'T00:00:00Z')

describe('Moteur de rapprochement', () => {
  it('rapprochement exact avec numéro de facture dans le libellé → confirmé automatiquement', () => {
    const i = inv({ partyName: 'Le Hub Coworking', number: 'FA-2026-03', totalTtcCents: 35000, issueDate: '2026-05-30' })
    const t = tx({ date: '2026-06-01', label: 'VIR LE HUB COWORKING FA-2026-03', amountCents: -35000 })
    const r = run([t], [i])
    expect(r.matches).toHaveLength(1)
    expect(r.matches[0]).toMatchObject({ status: 'confirmed', transactionId: t.id })
    expect(r.matches[0].allocations).toEqual([{ invoiceId: i.id, amountCents: 35000 }])
  })

  it('montant + nom + date sans numéro → seulement « proposé » (validation utilisateur)', () => {
    const i = inv({ partyName: 'Notion Labs, Inc.', totalTtcCents: 960, issueDate: '2026-06-01' })
    const r = run([tx({ date: '2026-06-02', label: 'PRLV NOTION LABS', amountCents: -960 })], [i])
    expect(r.matches[0].status).toBe('proposed')
  })

  it('« AMAZON EU SARL » ≈ « AMZN MKTPLACE » mais la similarité ne suffit pas sans montant', () => {
    expect(nameSimilarity('AMAZON EU SARL', 'CB AMZN MKTPLACE')).toBeGreaterThan(0.8)
    const i = inv({ partyName: 'Amazon EU SARL', totalTtcCents: 14280, issueDate: '2026-06-01' })
    const ok = run([tx({ date: '2026-06-02', label: 'CB AMZN MKTPLACE', amountCents: -14280 })], [i])
    expect(ok.matches[0].status).toBe('proposed') // jamais confirmé automatiquement sans référence
    const bad = run([tx({ date: '2026-06-02', label: 'CB AMZN MKTPLACE', amountCents: -9999 })], [i])
    expect(bad.matches).toHaveLength(0) // même nom, montant différent → aucun candidat
  })

  it('deux factures de même montant et un seul paiement → ambigu, rien n\'est choisi à la place de l\'utilisateur', () => {
    const a = inv({ partyName: 'Léa Martin', number: 'LM-1', totalTtcCents: 60000, issueDate: '2026-06-01' })
    const b = inv({ partyName: 'Léa Martin', number: 'LM-2', totalTtcCents: 60000, issueDate: '2026-06-02' })
    const t = tx({ date: '2026-06-05', label: 'VIR LEA MARTIN', amountCents: -60000 })
    const r = run([t], [a, b])
    expect(r.matches.map((m) => m.status)).toEqual(['ambiguous', 'ambiguous'])
    expect(reconStatus(t, r.matches, NOW)).toBe('ambiguous')
    expect(r.stats.ambiguous).toBe(1)
  })

  it('une dépense sans facture est « justificatif manquant » ; un virement/versement non', () => {
    const e = tx({ date: '2026-06-02', label: 'CB FIGMA', amountCents: -1500, category: 'software' })
    const p = tx({ date: '2026-06-02', label: 'VIR STRIPE PAYOUT', amountCents: 5000, type: 'payout' })
    const taxe = tx({ date: '2026-06-02', label: 'URSSAF', amountCents: -64000, category: 'taxes_social' })
    expect(reconStatus(e, [], NOW)).toBe('missing_receipt')
    expect(reconStatus(p, [], NOW)).toBe('no_receipt_needed')
    expect(reconStatus(taxe, [], NOW)).toBe('no_receipt_needed')
    expect(reconStatus({ ...e, snoozedUntil: '2026-07-01' }, [], NOW)).toBe('snoozed')
    expect(reconStatus({ ...e, receiptNotNeeded: true }, [], NOW)).toBe('no_receipt_needed')
  })

  it('paiement partiel : proposé, jamais auto-confirmé ; le solde reste dû', () => {
    const i = inv({ direction: 'sale', partyName: 'Maison Aubert', number: 'F-2026-01', totalTtcCents: 360000, issueDate: '2026-05-01', dueDate: '2026-05-31' })
    const t = tx({ date: '2026-05-20', label: 'VIR MAISON AUBERT F-2026-01 ACOMPTE', amountCents: 180000 })
    const r = run([t], [i])
    expect(r.matches[0].status).toBe('proposed')
    expect(r.matches[0].allocations[0].amountCents).toBe(180000)
    const confirmed = r.matches.map((m) => ({ ...m, status: 'confirmed' as const }))
    const st = invoiceState(i, data({ matches: confirmed, transactions: [t] }), NOW)
    expect(st).toMatchObject({ status: 'overdue', paidCents: 180000, outstandingCents: 180000 })
  })

  it('remboursement : proposé contre la facture déjà encaissée', () => {
    const i = inv({ direction: 'sale', partyName: 'Pixel & Co', number: 'F-2026-03', totalTtcCents: 108000, issueDate: '2026-04-01' })
    const pay = tx({ date: '2026-04-10', label: 'Charge — Pixel & Co F-2026-03', amountCents: 108000, source: 'stripe' })
    const r1 = run([pay], [i])
    expect(r1.matches[0].status).toBe('confirmed')
    const refund = tx({ date: '2026-04-20', label: 'Refund — Pixel & Co', amountCents: -10000, type: 'refund', source: 'stripe' })
    const r2 = run([pay, refund], [i], r1.matches)
    const m = r2.matches.find((x) => x.transactionId === refund.id)!
    expect(m.status).toBe('proposed')
    expect(m.allocations[0].amountCents).toBe(-10000)
  })

  it('un paiement qui solde deux factures du même client est proposé avec deux allocations', () => {
    const a = inv({ direction: 'sale', partyName: 'Cabinet Lefèvre', number: 'F-5', totalTtcCents: 144000, issueDate: '2026-05-01' })
    const b = inv({ direction: 'sale', partyName: 'Cabinet Lefèvre', number: 'F-8', totalTtcCents: 96000, issueDate: '2026-05-10' })
    const r = run([tx({ date: '2026-05-25', label: 'VIR CABINET LEFEVRE', amountCents: 240000 })], [a, b])
    expect(r.matches[0].status).toBe('proposed')
    expect(r.matches[0].allocations).toHaveLength(2)
  })

  it('les décisions de l\'utilisateur ne sont jamais écrasées ; un rejet est mémorisé', () => {
    const i = inv({ partyName: 'Notion', totalTtcCents: 960, issueDate: '2026-06-01' })
    const t = tx({ date: '2026-06-02', label: 'PRLV NOTION', amountCents: -960 })
    const first = run([t], [i])
    const rejected = first.matches.map((m) => ({ ...m, status: 'rejected' as const }))
    const again = run([t], [i], rejected)
    expect(again.matches.filter((m) => m.status !== 'rejected')).toHaveLength(0)
  })

  it('un versement Stripe n\'est jamais rapproché comme une vente', () => {
    const i = inv({ direction: 'sale', partyName: 'Client', totalTtcCents: 96510, issueDate: '2026-03-01' })
    const payout = tx({ date: '2026-03-08', label: 'VIR STRIPE', amountCents: 96510, type: 'payout' })
    expect(run([payout], [i]).matches).toHaveLength(0)
  })

  it('une facture client n\'est « impayée » que si les relevés couvrent l\'échéance', () => {
    const i = inv({ direction: 'sale', partyName: 'X', totalTtcCents: 10000, issueDate: '2026-04-01', dueDate: '2026-05-01' })
    expect(invoiceState(i, data({ invoices: [i] }), NOW)).toMatchObject({ status: 'to_check' }) // aucun relevé
    const early = tx({ date: '2026-04-10', label: 'autre', amountCents: 500 })
    expect(invoiceState(i, data({ transactions: [early] }), NOW).status).toBe('to_check') // relevé s'arrête avant l'échéance
    const late = tx({ date: '2026-06-10', label: 'autre', amountCents: 500 })
    expect(invoiceState(i, data({ transactions: [late] }), NOW)).toMatchObject({ status: 'overdue', daysLate: 45 })
  })
})
