import type { AppData, CompanyProfile, DocumentRecord, Extraction, FinancialAccount, ImportBatch, Invoice, Transaction, TxSource, TxType, VatLine } from '../domain/types.ts'
import { DEFAULT_SETTINGS } from '../domain/types.ts'
import { addDays } from '../domain/dates.ts'
import { categorize } from '../domain/categories.ts'
import { reconcilePayouts } from '../domain/importTransactions.ts'
import { confirmMatch, runMatching } from '../domain/matching.ts'

/** Données ENTIÈREMENT FICTIVES (entreprises, montants, numéros). Dates relatives à `now` pour que les retards restent cohérents. */
export const DEMO_COMPANY: CompanyProfile = {
  firstName: 'Camille', lastName: 'Démo', companyName: 'Studio Démo (fictif)', country: 'FR', legalStatus: 'sasu', taxRegime: 'reel_simplifie',
  activity: 'prestation_services', vatSubject: true, vatRegime: 'reel_simplifie', vatBasis: 'encaissements', hasAccountant: 'yes', goal: 'client_payments', onboarded: true,
}

export function buildDemoData(now: string): AppData {
  const d = (n: number) => addDays(now, -n)
  const createdAt = `${now}T08:00:00.000Z`
  const accounts: FinancialAccount[] = [
    { id: 'demo_acc_bank', name: 'Compte pro (fictif)', kind: 'bank', currency: 'EUR', openingBalanceCents: 1_200_000 },
    { id: 'demo_acc_stripe', name: 'Stripe (fictif)', kind: 'stripe', currency: 'EUR', openingBalanceCents: null },
    { id: 'demo_acc_paypal', name: 'PayPal (fictif)', kind: 'paypal', currency: 'EUR', openingBalanceCents: null },
  ]
  const batches: ImportBatch[] = []
  const transactions: Transaction[] = []
  const documents: DocumentRecord[] = []
  const invoices: Invoice[] = []
  let ti = 0; let di = 0; let ii = 0

  const addTx = (o: { date: string; label: string; amount: number; type: TxType; source: TxSource; ref?: string; fee?: number; cat?: string | null; flags?: string[] }) => {
    ti++
    const acc = { bank: 'demo_acc_bank', stripe: 'demo_acc_stripe', paypal: 'demo_acc_paypal', other: null }[o.source]
    const fee = o.fee ?? 0
    transactions.push({
      id: `demo_tx_${ti}`, date: o.date, label: o.label, amountCents: o.amount, currency: 'EUR', type: o.type, source: o.source, accountId: acc,
      externalRef: o.ref ?? null, feeCents: fee, netCents: o.amount >= 0 ? o.amount - fee : o.amount, batchId: `demo_batch_${o.source}`,
      category: o.cat !== undefined ? o.cat : o.type === 'expense' ? categorize(o.label) : o.type === 'fee' ? (o.source === 'bank' ? 'bank_fees' : 'payment_fees') : null,
      dedupeKey: `demo|${ti}`, receiptNotNeeded: false, snoozedUntil: null, flags: o.flags ?? [],
    })
    return `demo_tx_${ti}`
  }

  const extraction = (p: Partial<Extraction> & Pick<Extraction, 'documentType'>): Extraction => ({
    supplierName: null, customerName: null, invoiceNumber: null, issueDate: null, dueDate: null, totalHtCents: null, totalTtcCents: null, vatCents: null,
    vatRate: null, vatBreakdown: [], currency: 'EUR', suggestedCategory: null, paymentMethod: null, paymentReference: null, vatNumber: null, confidence: 0.95, notes: null, ...p,
  })

  const addDoc = (name: string, e: Extraction | null, status: DocumentRecord['status'], opts: { noInvoice?: boolean; error?: string; hash?: string } = {}) => {
    di++
    const id = `demo_doc_${di}`
    let invoiceId: string | null = null
    if (e && !opts.noInvoice && e.documentType !== 'unknown') {
      ii++
      invoiceId = `demo_inv_${ii}`
      const sale = e.documentType === 'sales_invoice'
      invoices.push({
        id: invoiceId, direction: sale ? 'sale' : 'purchase', number: e.invoiceNumber, partyName: (sale ? e.customerName : e.supplierName) ?? 'Tiers inconnu', vatNumber: e.vatNumber,
        issueDate: e.issueDate, dueDate: e.dueDate, totalHtCents: e.totalHtCents, vatCents: e.vatCents, totalTtcCents: e.totalTtcCents, currency: 'EUR',
        vatBreakdown: e.vatBreakdown, category: e.suggestedCategory, documentId: id, cancelled: false, paymentReference: null, createdAt,
      })
    }
    documents.push({ id, name, mimeType: name.endsWith('.jpg') ? 'image/jpeg' : 'application/pdf', size: 90_000 + di * 1_337, status, uploadedAt: createdAt, storagePath: null,
      contentHash: opts.hash ?? `demo-hash-${di}`, extraction: e, errorMessage: opts.error ?? null, invoiceId, corrections: [], demo: true })
    return id
  }

  const vat20 = (ht: number): VatLine[] => [{ rate: 20, baseCents: ht, vatCents: Math.round(ht * 0.2) }]
  const purchase = (name: string, supplier: string, number: string, issue: string, ht: number, vat: number, cat: string, extra: Partial<Extraction> = {}, status: DocumentRecord['status'] = 'validated') =>
    addDoc(name, extraction({ documentType: 'purchase_invoice', supplierName: supplier, invoiceNumber: number, issueDate: issue, totalHtCents: ht, vatCents: vat, totalTtcCents: ht + vat, vatRate: extra.vatBreakdown ? null : Math.round((vat / (ht || 1)) * 100), suggestedCategory: cat, ...extra }), status)
  const sale = (client: string, number: string, issue: string, due: string, ht: number) =>
    addDoc(`${number}.pdf`, extraction({ documentType: 'sales_invoice', supplierName: 'Studio Démo (fictif)', customerName: client, invoiceNumber: number, issueDate: issue, dueDate: due, totalHtCents: ht, vatCents: Math.round(ht * 0.2), totalTtcCents: ht + Math.round(ht * 0.2), vatRate: 20, vatBreakdown: vat20(ht), suggestedCategory: 'uncategorized' }), 'validated')

  const stripeFee = (g: number) => Math.round(g * 0.015) + 25

  // ─── Ventes (factures clients) et encaissements ────────────────────────────
  sale('Atelier Moreau', 'F-2026-101', d(95), d(65), 150_000)
  addTx({ date: d(63), label: 'Charge — Atelier Moreau', amount: 180_000, type: 'sale', source: 'stripe', ref: 'txn_demo_1001', fee: stripeFee(180_000) })
  sale('Nova Retail', 'F-2026-102', d(80), d(50), 240_000)
  addTx({ date: d(48), label: 'VIR SEPA NOVA RETAIL F-2026-102', amount: 288_000, type: 'sale', source: 'bank' })
  sale('Pixel & Co', 'F-2026-103', d(70), d(40), 90_000)
  addTx({ date: d(41), label: 'Charge — Pixel & Co', amount: 108_000, type: 'sale', source: 'stripe', ref: 'txn_demo_1002', fee: stripeFee(108_000) })
  addTx({ date: d(35), label: 'Refund — Pixel & Co', amount: -10_000, type: 'refund', source: 'stripe', ref: 'txn_demo_1003' })
  sale('Maison Aubert', 'F-2026-104', d(55), d(25), 300_000)
  addTx({ date: d(30), label: 'VIR MAISON AUBERT ACOMPTE', amount: 180_000, type: 'sale', source: 'bank' })
  sale('Cabinet Lefèvre', 'F-2026-105', d(60), d(30), 120_000)
  sale('Hôtel des Cimes', 'F-2026-106', d(45), d(15), 420_000)
  sale('Boulangerie Dupin', 'F-2026-107', d(20), d(-10), 45_000)
  sale('Cabinet Lefèvre', 'F-2026-108', d(38), d(8), 80_000)
  sale('Pixel & Co', 'F-2026-109', d(30), d(0), 125_000)
  addTx({ date: d(26), label: 'Pixel & Co — Express Checkout Payment', amount: 150_000, type: 'sale', source: 'paypal', ref: 'PP-DEMO-7781', fee: Math.round(150_000 * 0.029) + 35 })
  sale('Studio Bellevue', 'F-2026-110', d(12), d(-18), 60_000)
  // Ventes Stripe sans facture (particuliers)
  addTx({ date: d(21), label: 'Charge — Client particulier (atelier)', amount: 9_900, type: 'sale', source: 'stripe', ref: 'txn_demo_1004', fee: stripeFee(9_900) })
  addTx({ date: d(14), label: 'Charge — Client particulier (atelier)', amount: 9_900, type: 'sale', source: 'stripe', ref: 'txn_demo_1005', fee: stripeFee(9_900) })
  addTx({ date: d(6), label: 'Charge — Client particulier (atelier)', amount: 14_900, type: 'sale', source: 'stripe', ref: 'txn_demo_1006', fee: stripeFee(14_900) })
  // Versements : Stripe/PayPal → banque (NE doivent PAS compter comme des ventes)
  const s1 = 180_000 - stripeFee(180_000); const s3 = 108_000 - stripeFee(108_000) - 10_000
  addTx({ date: d(33), label: 'Payout', amount: -(s1 + s3), type: 'payout', source: 'stripe', ref: 'po_demo_1' })
  addTx({ date: d(31), label: 'VIR STRIPE PAYOUT', amount: s1 + s3, type: 'payout', source: 'bank' })
  const pnet = 150_000 - (Math.round(150_000 * 0.029) + 35)
  addTx({ date: d(22), label: 'Retrait vers compte bancaire — General Withdrawal', amount: -pnet, type: 'payout', source: 'paypal', ref: 'PP-DEMO-W1' })
  addTx({ date: d(20), label: 'VIR PAYPAL EUROPE', amount: pnet, type: 'payout', source: 'bank' })
  addTx({ date: d(9), label: 'Stripe — frais mensuels de service', amount: -2_500, type: 'fee', source: 'stripe', ref: 'txn_demo_fee_1', cat: 'payment_fees' })

  // ─── Abonnements mensuels (prélèvements + factures) ────────────────────────
  const monthly = (supplier: string, bankLabel: string, ttc: number, vat: number, cat: string, key: string, offsets: number[], withRef: boolean) =>
    offsets.forEach((o, k) => {
      const num = `${key}-2026-${String(k + 1).padStart(2, '0')}`
      purchase(`${key.toLowerCase()}_${num}.pdf`, supplier, num, d(o + 1), ttc - vat, vat, cat)
      addTx({ date: d(o), label: withRef ? `${bankLabel} ${num}` : bankLabel, amount: -ttc, type: 'expense', source: 'bank' })
    })
  monthly('Notion Labs, Inc.', 'PRLV NOTION LABS', 960, 160, 'software', 'NTN', [95, 65, 35, 5], false)
  monthly('Adobe Systems Software Ireland', 'CB ADOBE *CREATIVE CLOUD', 7199, 1200, 'software', 'ADB', [92, 62, 32, 2], false)
  monthly('Google Ireland Limited', 'PRLV GOOGLE WORKSPACE', 1380, 230, 'software', 'GWS', [65, 35, 5], false)
  monthly('Le Hub Coworking', 'VIR LE HUB COWORKING', 35_000, 5_833, 'rent', 'FA', [90, 60, 30], true)
  // OVH : 2 factures + 1 doublon importé deux fois (même numéro)
  const ovh1 = purchase('ovh_OVH-884210.pdf', 'OVH SAS', 'OVH-884210', d(91), 1000, 200, 'hosting')
  purchase('ovh_OVH-884210 (copie).pdf', 'OVH SAS', 'OVH-884210', d(91), 1000, 200, 'hosting', {}, 'needs_review')
  purchase('ovh_OVH-912033.pdf', 'OVH SAS', 'OVH-912033', d(31), 1000, 200, 'hosting')
  addTx({ date: d(90), label: 'PRLV OVH SAS OVH-884210', amount: -1200, type: 'expense', source: 'bank' })
  addTx({ date: d(30), label: 'PRLV OVH SAS OVH-912033', amount: -1200, type: 'expense', source: 'bank' })
  void ovh1

  // ─── Achats ponctuels ──────────────────────────────────────────────────────
  purchase('amazon_commande.pdf', 'Amazon EU SARL', 'AMZ-DEMO-5521', d(41), 11_900, 2_380, 'office', { confidence: 0.78 }, 'needs_review')
  addTx({ date: d(40), label: 'CB AMZN MKTPLACE', amount: -14_280, type: 'expense', source: 'bank' })
  purchase('sncf_billet.pdf', 'SNCF Voyageurs', 'SNCF-77421', d(53), 5_818, 582, 'travel')
  addTx({ date: d(52), label: 'CB SNCF CONNECT', amount: -6_400, type: 'expense', source: 'bank' })
  purchase('openai_api.pdf', 'OpenAI, LLC', 'OA-DEMO-3310', null as unknown as string, 1_833, 367, 'software', { issueDate: null, confidence: 0.55 }, 'needs_review')
  addTx({ date: d(18), label: 'CB OPENAI *API USAGE', amount: -2_200, type: 'expense', source: 'bank' })
  // Deux factures identiques d'un freelance, un seul paiement → rapprochement ambigu
  purchase('lea_martin_FR-014.pdf', 'Léa Martin (freelance)', 'LM-014', d(49), 50_000, 10_000, 'subcontracting')
  purchase('lea_martin_FR-015.pdf', 'Léa Martin (freelance)', 'LM-015', d(48), 50_000, 10_000, 'subcontracting')
  addTx({ date: d(40), label: 'VIR LEA MARTIN', amount: -60_000, type: 'expense', source: 'bank' })
  // Ticket de restaurant avec plusieurs taux de TVA
  addDoc('ticket_bistro.jpg', extraction({ documentType: 'receipt', supplierName: 'Le Bistro du Port (fictif)', invoiceNumber: 'T-0412', issueDate: d(22), totalHtCents: 4_292, vatCents: 558, totalTtcCents: 4_850,
    vatBreakdown: [{ rate: 10, baseCents: 3_000, vatCents: 300 }, { rate: 20, baseCents: 1_292, vatCents: 258 }], suggestedCategory: 'meals', paymentMethod: 'Carte bancaire', confidence: 0.83 }), 'validated')
  addTx({ date: d(22), label: 'CB LE BISTRO DU PORT', amount: -4_850, type: 'expense', source: 'bank' })
  purchase('meta_ads.pdf', 'Meta Platforms Ireland Ltd', 'META-DEMO-8841', d(27), 12_000, 0, 'ads', { notes: 'TVA non facturée (autoliquidation probable).', vatNumber: 'IE9692928F' })
  addTx({ date: d(26), label: 'CB FACEBK ADS', amount: -12_000, type: 'expense', source: 'bank', cat: 'ads' })
  // Photo illisible
  addDoc('photo_floue.jpg', null, 'error', { error: 'Image illisible : impossible d\'extraire le texte. Reprenez la photo avec plus de lumière.' })

  // ─── Dépenses sans justificatif ────────────────────────────────────────────
  addTx({ date: d(14), label: 'CB FIGMA', amount: -1_500, type: 'expense', source: 'bank' })
  addTx({ date: d(10), label: 'CB UBER *TRIP', amount: -1_890, type: 'expense', source: 'bank' })
  addTx({ date: d(10), label: 'CB UBER *TRIP', amount: -1_890, type: 'expense', source: 'bank' }) // doublon potentiel
  addTx({ date: d(8), label: 'CB PARKING Q-PARK LYON', amount: -750, type: 'expense', source: 'bank' })
  addTx({ date: d(25), label: 'CB CAVE SAINT-HONORE', amount: -8_500, type: 'expense', source: 'bank', cat: 'gifts' })
  addTx({ date: d(12), label: 'CB DELIVEROO', amount: -2_340, type: 'expense', source: 'bank' })
  addTx({ date: d(16), label: 'CB TOTALENERGIES', amount: -5_430, type: 'expense', source: 'bank' })
  addTx({ date: d(3), label: 'CB BOULANGERIE PAUL', amount: -1_260, type: 'expense', source: 'bank' })
  // ─── Opérations sans facture attendue ──────────────────────────────────────
  addTx({ date: d(45), label: 'PRLV URSSAF', amount: -64_000, type: 'expense', source: 'bank', cat: 'taxes_social' })
  addTx({ date: d(30), label: 'DGFIP TVA', amount: -41_200, type: 'expense', source: 'bank', cat: 'taxes_social' })
  addTx({ date: d(62), label: 'FRAIS TENUE DE COMPTE', amount: -900, type: 'fee', source: 'bank' })
  addTx({ date: d(32), label: 'FRAIS TENUE DE COMPTE', amount: -900, type: 'fee', source: 'bank' })
  addTx({ date: d(50), label: 'VIREMENT INTERNE EPARGNE', amount: -100_000, type: 'transfer', source: 'bank' })
  addTx({ date: d(4), label: 'COMMISSION CB', amount: -450, type: 'fee', source: 'bank' })

  for (const src of ['bank', 'stripe', 'paypal'] as const) {
    const n = transactions.filter((t) => t.source === src).length
    batches.push({ id: `demo_batch_${src}`, filename: { bank: 'releve_banque_demo.csv', stripe: 'stripe_demo.csv', paypal: 'paypal_demo.csv' }[src], source: src, accountId: `demo_acc_${src}`, importedAt: createdAt, rowCount: n, insertedCount: n, duplicateCount: 0, skippedCount: 0 })
  }

  const txs = reconcilePayouts(transactions)
  const run = runMatching(txs, invoices, [], DEFAULT_SETTINGS.match, createdAt)
  // Simule un utilisateur qui a déjà validé les propositions les plus anciennes ; les récentes et les cas ambigus restent à traiter.
  let matches = run.matches
  for (const m of run.matches) {
    const tx = txs.find((t) => t.id === m.transactionId)!
    if (m.status === 'proposed' && tx.date <= d(35) && !/MARTIN|AUBERT|Express Checkout/i.test(tx.label)) matches = confirmMatch(matches, m.id, createdAt)
  }

  // Les décisions déjà prises débloquent de nouvelles propositions (ex. remboursement d'une vente confirmée).
  matches = runMatching(txs, invoices, matches, DEFAULT_SETTINGS.match, createdAt).matches

  return {
    company: DEMO_COMPANY, accounts, batches, documents, invoices, transactions: txs, matches, reminders: [], dismissedAnomalies: {}, audit: [], settings: DEFAULT_SETTINGS, messages: [],
  }
}

const SAMPLE_SUPPLIERS: [string, string, string, number][] = [
  ['Papeterie Fictive SARL', 'office', 'PF', 4_200], ['Hébergement Exemple SAS', 'hosting', 'HE', 1_800], ['Atelier Imaginaire', 'subcontracting', 'AI', 25_000],
  ['Café Imaginaire', 'meals', 'CI', 2_650], ['Logiciel Fictif Inc.', 'software', 'LF', 3_900],
]
/** Document d'exemple 100 % fictif pour tester l'import en démo : un tirage sur trois a des champs manquants (pour montrer la correction manuelle). */
export function sampleExtraction(n: number, now: string): Extraction {
  const [name, cat, pfx, ttc] = SAMPLE_SUPPLIERS[n % SAMPLE_SUPPLIERS.length]
  const ht = Math.round(ttc / 1.2)
  const vat = ttc - ht
  const incomplete = n % 3 === 2
  return {
    documentType: 'purchase_invoice', supplierName: name, customerName: 'Studio Démo (fictif)', invoiceNumber: `${pfx}-${String(1000 + n)}`, issueDate: incomplete ? null : addDays(now, -(2 + n)), dueDate: null,
    totalHtCents: ht, vatCents: vat, totalTtcCents: incomplete ? null : ttc, vatRate: 20, vatBreakdown: [], currency: 'EUR', suggestedCategory: cat, paymentMethod: 'Carte bancaire',
    paymentReference: null, vatNumber: null, confidence: incomplete ? 0.52 : 0.94, notes: 'Document fictif généré pour la démonstration.',
  }
}
