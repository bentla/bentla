import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { detectMapping, detectSource, mergeTransactions, normalizeRows, parseCsvText, parseXlsx } from '../src/domain/importTransactions.ts'
import { parseAmount } from '../src/domain/money.ts'

const bankCsv = `Date;Libellé;Débit;Crédit
05/03/2026;CB AMAZON EU;42,50;
06/03/2026;VIR SEPA CLIENT DURAND F-2026-12;;1 200,00
07/03/2026;VIR STRIPE PAYOUT;;980,00
08/03/2026;VIREMENT INTERNE EPARGNE;500,00;
09/03/2026;CB RESTAURANT;18,00;
09/03/2026;CB RESTAURANT;18,00;`

const stripeCsv = `id,Type,Source,Amount,Fee,Net,Currency,Created (UTC),Description
txn_1,charge,ch_1,120.00,3.49,116.51,eur,2026-03-04 10:11,Facture 1
txn_2,refund,re_1,-20.00,0.00,-20.00,eur,2026-03-06 09:00,Remboursement
txn_3,payout,po_1,-96.51,0.00,-96.51,eur,2026-03-07 03:00,Payout
txn_4,stripe_fee,,-2.50,0.00,-2.50,eur,2026-03-08 00:00,Frais`

const paypalCsv = `"Date","Time","TimeZone","Name","Type","Status","Currency","Gross","Fee","Net","From Email Address","Transaction ID"
"03/15/2026","10:00:00","CET","Client A","Express Checkout Payment","Completed","EUR","1,234.56","-45.00","1,189.56","a@x.com","PP1"
"03/20/2026","10:00:00","CET","","General Withdrawal","Completed","EUR","-1,189.56","0.00","-1,189.56","","PP2"
"03/21/2026","10:00:00","CET","Client B","Express Checkout Payment","Pending","EUR","50.00","-2.00","48.00","b@x.com","PP3"`

describe('Import de transactions', () => {
  it('parse les montants à la française et à l\'anglaise', () => {
    expect(parseAmount('1 234,56 €')).toBe(123456)
    expect(parseAmount('1.234,56')).toBe(123456)
    expect(parseAmount('1,234.56')).toBe(123456)
    expect(parseAmount('(12.50)')).toBe(-1250)
    expect(parseAmount('-0,10')).toBe(-10)
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('0.1')! + parseAmount('0.2')!).toBe(30) // aucun flottant : 10 + 20 centimes
  })

  it('relevé bancaire CSV : mapping automatique, signes, types, versements et transferts', () => {
    const t = parseCsvText(bankCsv)
    expect(detectSource(t.headers)).toBe('bank')
    const m = detectMapping(t.headers)
    expect(m).toMatchObject({ date: 'Date', label: 'Libellé', debit: 'Débit', credit: 'Crédit' })
    const r = normalizeRows(t, { source: 'bank', mapping: m })
    expect(r.transactions).toHaveLength(6)
    const by = (l: string) => r.transactions.find((x) => x.label.includes(l))!
    expect(by('AMAZON').amountCents).toBe(-4250)
    expect(by('AMAZON').type).toBe('expense')
    expect(by('DURAND').amountCents).toBe(120000)
    expect(by('DURAND').type).toBe('sale')
    expect(by('STRIPE').type).toBe('payout')
    expect(by('EPARGNE').type).toBe('transfer')
    // deux lignes identiques dans le même fichier restent distinctes
    const rest = r.transactions.filter((x) => x.label === 'CB RESTAURANT')
    expect(new Set(rest.map((x) => x.dedupeKey)).size).toBe(2)
  })

  it('une transaction importée deux fois n\'est pas dupliquée', () => {
    const t = parseCsvText(bankCsv)
    const first = normalizeRows(t, { source: 'bank', mapping: detectMapping(t.headers) }).transactions
    const merged1 = mergeTransactions([], first)
    expect(merged1.inserted).toHaveLength(6)
    const again = normalizeRows(t, { source: 'bank', mapping: detectMapping(t.headers) }).transactions
    const merged2 = mergeTransactions(merged1.merged, again)
    expect(merged2.inserted).toHaveLength(0)
    expect(merged2.duplicates).toHaveLength(6)
    expect(merged2.merged).toHaveLength(6)
  })

  it('export Stripe : brut / frais / net, remboursement, versement', () => {
    const t = parseCsvText(stripeCsv)
    expect(detectSource(t.headers)).toBe('stripe')
    const r = normalizeRows(t, { source: 'stripe', mapping: detectMapping(t.headers) })
    const types = r.transactions.map((x) => x.type)
    expect(types).toEqual(['sale', 'refund', 'payout', 'fee'])
    expect(r.transactions[0]).toMatchObject({ amountCents: 12000, feeCents: 349, netCents: 11651, externalRef: 'txn_1' })
  })

  it('export PayPal : dates US détectées, milliers, retrait = versement, lignes en attente ignorées', () => {
    const t = parseCsvText(paypalCsv)
    expect(detectSource(t.headers)).toBe('paypal')
    const r = normalizeRows(t, { source: 'paypal', mapping: detectMapping(t.headers) })
    expect(r.transactions).toHaveLength(2)
    expect(r.transactions[0]).toMatchObject({ date: '2026-03-15', amountCents: 123456, feeCents: 4500, type: 'sale' })
    expect(r.transactions[1].type).toBe('payout')
    expect(r.skipped[0].reason).toMatch(/Pending/)
  })

  it('un versement Stripe apparié à son entrée bancaire devient un versement, pas une vente', () => {
    const s = normalizeRows(parseCsvText(stripeCsv), { source: 'stripe', mapping: detectMapping(parseCsvText(stripeCsv).headers) }).transactions
    const b = normalizeRows(parseCsvText('Date;Libellé;Montant\n08/03/2026;VIREMENT RECU 8821;96,51'), { source: 'bank', mapping: detectMapping(['Date', 'Libellé', 'Montant']) }).transactions
    expect(b[0].type).toBe('sale') // sans appariement, une entrée sans mot-clé est une vente
    const { merged } = mergeTransactions([], [...s, ...b])
    expect(merged.find((t) => t.source === 'bank')!.type).toBe('payout')
  })

  it('XLSX compatible (lignes de titre ignorées, dates Excel)', () => {
    const ws = XLSX.utils.aoa_to_sheet([['Export Banque'], [], ['Date', 'Libellé', 'Montant'], [new Date(Date.UTC(2026, 2, 5)), 'CB TEST', -12.5]])
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const t = parseXlsx(buf)
    const r = normalizeRows(t, { source: 'bank', mapping: detectMapping(t.headers) })
    expect(r.transactions).toHaveLength(1)
    expect(r.transactions[0]).toMatchObject({ date: '2026-03-05', amountCents: -1250 })
  })

  it('lignes illisibles ignorées avec raison', () => {
    const t = parseCsvText('Date;Libellé;Montant\nnope;X;10\n01/03/2026;Y;abc')
    const r = normalizeRows(t, { source: 'bank', mapping: detectMapping(t.headers) })
    expect(r.transactions).toHaveLength(0)
    expect(r.skipped.map((s) => s.reason)).toEqual(['Date illisible', 'Montant illisible'])
  })
})
