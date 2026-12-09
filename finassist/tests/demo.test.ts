import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { buildDemoData } from '../src/demo/demoData.ts'
import { buildDashboard, buildSummary } from '../src/domain/kpis.ts'
import { resolvePeriod } from '../src/domain/dates.ts'
import { detectAnomalies } from '../src/domain/anomalies.ts'
import { invoiceState, reconStatus } from '../src/domain/derive.ts'
import { estimateContributions, estimateVat, featuresFor } from '../src/domain/tax.ts'
import { answerLocally } from '../src/domain/assistantTools.ts'
import { draftReminder, suggestLevel } from '../src/domain/reminders.ts'
import { buildAccountantZip, buildCsvFiles, buildPackSummary, toCsv } from '../src/domain/export.ts'
import { NOW, data as mkData, inv } from './helpers.ts'
import type { AppData, CompanyProfile } from '../src/domain/types.ts'

const demo = buildDemoData(NOW)

describe('Jeu de données de démonstration', () => {
  it('contient 50 transactions et 35 documents, tous fictifs', () => {
    expect(demo.transactions).toHaveLength(50)
    expect(demo.documents).toHaveLength(35)
    expect(demo.documents.every((d) => d.demo)).toBe(true)
    expect(demo.company?.companyName).toMatch(/fictif/i)
  })

  it('couvre tous les cas : confirmés, ambigus, manquants, impayés, partiels, frais, doublons', () => {
    const st = demo.transactions.map((t) => reconStatus(t, demo.matches, NOW))
    expect(st).toContain('confirmed'); expect(st).toContain('ambiguous'); expect(st).toContain('proposed'); expect(st).toContain('missing_receipt'); expect(st).toContain('to_review')
    const inv = demo.invoices.filter((i) => i.direction === 'sale').map((i) => invoiceState(i, demo, NOW).status)
    expect(inv).toEqual(expect.arrayContaining(['paid', 'overdue', 'pending']))
    expect(demo.transactions.some((t) => t.feeCents > 0)).toBe(true)
    const kinds = detectAnomalies(demo, NOW).map((a) => a.kind)
    expect(kinds).toEqual(expect.arrayContaining(['duplicate_invoice', 'duplicate_payment', 'missing_receipt', 'recurring_subscription', 'invoice_without_payment']))
  })

  it('les versements Stripe/PayPal ne sont pas comptés comme des ventes', () => {
    const payouts = demo.transactions.filter((t) => t.type === 'payout')
    expect(payouts.length).toBe(4)
    const all = buildDashboard(demo, resolvePeriod('all', NOW), NOW)
    const sales = demo.transactions.filter((t) => t.type === 'sale' || t.type === 'refund').reduce((a, t) => a + t.amountCents, 0)
    expect(all.receivedCents.value).toBe(sales)
    // les 2 entrées bancaires « VIR STRIPE PAYOUT / PAYPAL » sont bien des versements
    expect(demo.transactions.filter((t) => t.source === 'bank' && /STRIPE|PAYPAL/.test(t.label)).every((t) => t.type === 'payout')).toBe(true)
  })

  it('le tableau de bord est calculé à partir des données', () => {
    const d = buildDashboard(demo, resolvePeriod('all', NOW), NOW)
    expect(d.hasTransactions).toBe(true)
    expect(d.missingReceipts).toBe(8)
    expect(d.overdueCount).toBeGreaterThanOrEqual(3)
    expect(d.unpaidCents.value).toBeGreaterThan(0)
    expect(d.bankBalanceCents.value).not.toBeNull()
    expect(d.byCategory.length).toBeGreaterThan(3)
    expect(d.topActions.length).toBeGreaterThan(2)
    expect(buildSummary(d, 'Tout')).toMatch(/justificatifs? (sont manquants|est manquant)/)
  })

  it('état vide : aucune donnée présentée comme définitive', () => {
    const d = buildDashboard(mkData(), resolvePeriod('this_month', NOW), NOW)
    expect(d.hasTransactions).toBe(false)
    expect(d.receivedCents.complete).toBe(false)
    expect(d.reconciliationRate.value).toBeNull()
    expect(buildSummary(d, 'Ce mois-ci')).toMatch(/Importez/)
  })
})

const company = (o: Partial<CompanyProfile>): CompanyProfile => ({ ...demo.company!, ...o })
describe('TVA et charges', () => {
  const p = resolvePeriod('year', NOW)
  it('micro-entrepreneur en franchise en base : aucune fonctionnalité de TVA', () => {
    const c = company({ legalStatus: 'micro_entrepreneur', taxRegime: 'micro', vatSubject: false, vatRegime: 'franchise', vatBasis: 'unknown', activity: 'prestation_services' })
    const d: AppData = { ...demo, company: c }
    expect(featuresFor(c)).toMatchObject({ showVat: false, showContributions: true, vatLabel: 'Charges' })
    expect(estimateVat(d, p)).toMatchObject({ available: false, collectedCents: 0 })
    const k = estimateContributions(d, p, NOW)
    expect(k.available).toBe(true)
    expect(k.needsConfirmation).toBe(true) // taux indicatif jamais présenté comme définitif
    expect(featuresFor(demo.company).showVat).toBe(true) // SASU assujettie : TVA visible, pas de cotisations micro
    expect(featuresFor(demo.company).showContributions).toBe(false)
  })

  it('SASU assujettie : TVA collectée au prorata des encaissements confirmés, déductible limitée aux justificatifs validés', () => {
    const v = estimateVat(demo, p)
    expect(v.available).toBe(true)
    expect(v.basis).toBe('encaissements')
    expect(v.collectedCents).toBeGreaterThan(0)
    expect(v.deductibleCents).toBeGreaterThan(0)
    expect(v.toPayCents).toBe(v.collectedCents - v.deductibleCents)
    expect(v.docsToVerify.length).toBeGreaterThan(0) // docs non validés / catégories soumises à conditions
    expect(v.docsToVerify.some((x) => /non validé/.test(x.reason))).toBe(true)
    const debits = estimateVat(demo, p, 'debits')
    expect(debits.collectedCents).toBeGreaterThanOrEqual(v.collectedCents) // sur les débits, toutes les factures émises comptent
  })

  it('pays ou régime inconnu : « estimation indisponible », jamais un chiffre inventé', () => {
    expect(estimateVat({ ...demo, company: company({ country: 'BE' }) }, p).reason).toMatch(/indisponible/)
    expect(estimateVat({ ...demo, company: company({ vatRegime: 'unknown' }) }, p).reason).toMatch(/comptable/)
    expect(estimateContributions({ ...demo, company: company({ legalStatus: 'sasu' }) }, p, NOW).available).toBe(false)
    const override = { ...demo, company: company({ legalStatus: 'ei', taxRegime: 'micro' }), settings: { ...demo.settings, contributionRateOverride: 10 } }
    expect(estimateContributions(override, p, NOW).ratePct).toBe(10)
  })
})

describe('Relances', () => {
  it('niveau suggéré selon le retard et l\'historique ; brouillon éditable, jamais envoyé', () => {
    expect(suggestLevel(-3, [])).toBe('before')
    expect(suggestLevel(5, [])).toBe('first')
    expect(suggestLevel(20, [{ markedSentAt: '2026-01-01' } as never])).toBe('second')
    expect(suggestLevel(45, [{ markedSentAt: 'x' }, { markedSentAt: 'y' }] as never)).toBe('firm')
    const i = inv({ direction: 'sale', partyName: 'Hôtel des Cimes', number: 'F-2026-106', totalTtcCents: 504000, dueDate: '2026-05-31' })
    const dr = draftReminder(i, 'first', demo.company, 504000, NOW)
    expect(dr.body).toContain('F-2026-106'); expect(dr.body).toContain('5 040,00')
    expect(dr.subject).toMatch(/F-2026-106/)
  })
})

describe('Assistant (outils déterministes)', () => {
  it('répond avec des chiffres calculés et cite ses sources', () => {
    const r = answerLocally('Quels clients ne m\'ont pas payé ?', demo, NOW)
    expect(r.text).toMatch(/Cabinet Lefèvre|Hôtel des Cimes/)
    expect(r.sources.length).toBeGreaterThan(0)
    expect(r.sources[0].kind).toBe('invoice')
    const m = answerLocally('Quelles factures me manquent ?', demo, NOW)
    expect(m.text).toMatch(/8 dépenses/)
    const a = answerLocally('Quels abonnements logiciels ai-je ?', demo, NOW)
    expect(a.text).toMatch(/Notion|Adobe/)
  })
  it('prépare un brouillon de relance sans rien envoyer', () => {
    const r = answerLocally('Prépare-moi une relance pour Hôtel des Cimes', demo, NOW)
    expect(r.draft?.body).toMatch(/Hôtel des Cimes|F-2026-106/)
    expect(r.text).toMatch(/rien n'est envoyé/)
  })
  it('sans données : demande d\'importer plutôt que d\'inventer', () => {
    expect(answerLocally('Combien ai-je encaissé ce mois-ci ?', mkData(), NOW).text).toMatch(/aucune transaction/i)
  })
  it('estimations fiscales clairement étiquetées', () => {
    expect(answerLocally('Combien dois-je prévoir pour mes prochaines échéances ?', demo, NOW).text).toMatch(/estimation/i)
  })
})

describe('Export comptable', () => {
  const p = resolvePeriod('all', NOW)
  it('CSV : séparateur ;, BOM, neutralisation des formules', () => {
    const csv = toCsv(['a', 'b'], [['=HYPERLINK("x")', 'ok;ok'], ['-12,50', '@cmd']])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('"ok;ok"'); expect(csv).toContain(`'@cmd`)
    const files = buildCsvFiles(demo, p, NOW)
    expect(Object.keys(files)).toEqual(['transactions.csv', 'factures_achats.csv', 'factures_ventes.csv', 'rapprochements_valides.csv', 'elements_non_resolus.csv'])
    expect(files['transactions.csv'].split('\r\n').length).toBe(50 + 2)
  })
  it('synthèse : éléments non résolus listés', () => {
    const s = buildPackSummary(demo, p, NOW)
    expect(s.unresolved.length).toBeGreaterThan(8)
    expect(s.counts.transactions).toBe(50)
  })
  it('archive ZIP : CSV + PDF récapitulatif + documents (jamais présentée comme un FEC)', async () => {
    const bytes = await buildAccountantZip(demo, p, NOW)
    const zip = await JSZip.loadAsync(bytes)
    const names = Object.keys(zip.files)
    expect(names).toEqual(expect.arrayContaining(['transactions.csv', 'rapport_recapitulatif.pdf', 'LISEZ-MOI.txt']))
    expect(names.filter((n) => n.startsWith('documents/achats/') && !n.endsWith('/')).length).toBeGreaterThan(10)
    expect(names.filter((n) => n.startsWith('documents/ventes/') && !n.endsWith('/')).length).toBe(10)
    const pdf = await zip.file('rapport_recapitulatif.pdf')!.async('uint8array')
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-')
    expect(await zip.file('LISEZ-MOI.txt')!.async('string')).toMatch(/PAS un FEC/)
  })
})
