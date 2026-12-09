import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import type { AppData, DocumentRecord } from './types.ts'
import { inPeriod, type Period } from './dates.ts'
import { categoryLabel } from './categories.ts'
import { estimateContributions, estimateVat, featuresFor } from './tax.ts'
import { invoiceState, reconStatus, RECON_LABEL } from './derive.ts'
import { formatMoney } from './money.ts'
import { revenueOf, spendOf } from './kpis.ts'

const amt = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','))
const esc = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}` // neutralise l'injection de formules dans Excel
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const toCsv = (header: string[], rows: unknown[][]): string => '﻿' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n') + '\r\n'

export interface PackSummary {
  period: Period
  counts: { purchases: number; sales: number; transactions: number; confirmed: number; unresolved: number; documents: number }
  revenueCents: number
  expensesCents: number
  vat: ReturnType<typeof estimateVat>
  contributions: ReturnType<typeof estimateContributions>
  unresolved: { kind: string; label: string }[]
}

export function buildPackSummary(data: AppData, period: Period, now: string): PackSummary {
  const txs = data.transactions.filter((t) => inPeriod(t.date, period))
  const sp = spendOf(txs)
  const unresolved: PackSummary['unresolved'] = []
  for (const t of txs) {
    const s = reconStatus(t, data.matches, now)
    if (s === 'missing_receipt' || s === 'proposed' || s === 'ambiguous' || s === 'to_review') unresolved.push({ kind: RECON_LABEL[s], label: `${t.date} · ${t.label} · ${formatMoney(t.amountCents, t.currency)}` })
  }
  for (const i of data.invoices) {
    if (i.direction === 'sale' && inPeriod(i.issueDate, period)) {
      const st = invoiceState(i, data, now)
      if (st.status === 'overdue' || st.status === 'to_check') unresolved.push({ kind: st.status === 'overdue' ? 'Facture client impayée' : 'Facture client à vérifier', label: `${i.partyName} · ${i.number ?? ''} · ${formatMoney(i.totalTtcCents, i.currency)}` })
    }
  }
  for (const d of data.documents) if (d.status === 'needs_review' || d.status === 'error') unresolved.push({ kind: d.status === 'error' ? 'Document en erreur' : 'Document à vérifier', label: d.name })
  return {
    period,
    counts: {
      purchases: data.invoices.filter((i) => i.direction === 'purchase' && inPeriod(i.issueDate, period)).length,
      sales: data.invoices.filter((i) => i.direction === 'sale' && inPeriod(i.issueDate, period)).length,
      transactions: txs.length, confirmed: data.matches.filter((m) => m.status === 'confirmed' && txs.some((t) => t.id === m.transactionId)).length,
      unresolved: unresolved.length, documents: data.documents.length,
    },
    revenueCents: revenueOf(txs), expensesCents: sp.expenses + sp.fees,
    vat: estimateVat(data, period), contributions: estimateContributions(data, period, now), unresolved,
  }
}

export function buildCsvFiles(data: AppData, period: Period, now: string): Record<string, string> {
  const txs = data.transactions.filter((t) => inPeriod(t.date, period)).sort((a, b) => a.date.localeCompare(b.date))
  const invInP = (dir: 'sale' | 'purchase') => data.invoices.filter((i) => i.direction === dir && inPeriod(i.issueDate, period))
  const invRows = (dir: 'sale' | 'purchase') => invInP(dir).map((i) => {
    const st = invoiceState(i, data, now)
    return [i.number, i.partyName, i.issueDate, i.dueDate, amt(i.totalHtCents), amt(i.vatCents), amt(i.totalTtcCents), i.currency, categoryLabel(i.category), amt(st.paidCents), amt(st.outstandingCents), st.status, i.vatNumber]
  })
  const invHeader = ['Numéro', 'Tiers', 'Date émission', 'Échéance', 'HT', 'TVA', 'TTC', 'Devise', 'Catégorie', 'Payé', 'Reste dû', 'Statut', 'N° TVA']
  const invById = new Map(data.invoices.map((i) => [i.id, i]))
  const matchRows = data.matches.filter((m) => m.status === 'confirmed').flatMap((m) => {
    const t = data.transactions.find((x) => x.id === m.transactionId)
    if (!t || !inPeriod(t.date, period)) return []
    return m.allocations.map((a) => [t.date, t.label, amt(t.amountCents), invById.get(a.invoiceId)?.number ?? '', invById.get(a.invoiceId)?.partyName ?? '', amt(a.amountCents), m.origin === 'user' ? 'validé par l\'utilisateur' : 'automatique', m.decidedAt?.slice(0, 10) ?? ''])
  })
  return {
    'transactions.csv': toCsv(['Date', 'Libellé', 'Montant brut', 'Frais', 'Net', 'Devise', 'Type', 'Source', 'Catégorie', 'Référence', 'Statut de rapprochement'],
      txs.map((t) => [t.date, t.label, amt(t.amountCents), amt(t.feeCents), amt(t.netCents), t.currency, t.type, t.source, categoryLabel(t.category), t.externalRef, RECON_LABEL[reconStatus(t, data.matches, now)]])),
    'factures_achats.csv': toCsv(invHeader, invRows('purchase')),
    'factures_ventes.csv': toCsv(invHeader, invRows('sale')),
    'rapprochements_valides.csv': toCsv(['Date transaction', 'Libellé', 'Montant transaction', 'N° facture', 'Tiers', 'Montant alloué', 'Origine', 'Décidé le'], matchRows),
    'elements_non_resolus.csv': toCsv(['Nature', 'Détail'], buildPackSummary(data, period, now).unresolved.map((u) => [u.kind, u.label])),
  }
}

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, ' ')

export function buildSummaryPdf(data: AppData, period: Period, now: string): ArrayBuffer {
  const s = buildPackSummary(data, period, now)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = 20
  const line = (text: string, size = 10, bold = false, gap = 6) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size)
    const lines = doc.splitTextToSize(strip(text), 175) as string[]
    for (const l of lines) { if (y > 280) { doc.addPage(); y = 20 } doc.text(l, 18, y); y += gap }
  }
  line('Dossier de preparation comptable', 18, true, 9)
  line(`${data.company?.companyName ?? ''} — periode : ${period.label}${period.from ? ` (${period.from} au ${period.to})` : ''}`, 10)
  line(`Genere le ${now}. Document de travail : ce n'est pas un FEC reglementaire ni une comptabilite certifiee.`, 9)
  y += 3
  line('Synthese', 13, true, 8)
  line(`Recettes encaissees : ${formatMoney(s.revenueCents)}`)
  line(`Depenses (hors versements et transferts) : ${formatMoney(s.expensesCents)}`)
  line(`${s.counts.transactions} transactions, ${s.counts.purchases} factures d'achat, ${s.counts.sales} factures de vente, ${s.counts.confirmed} rapprochements valides.`)
  y += 3
  line('Estimations (a verifier avec votre comptable)', 13, true, 8)
  if (featuresFor(data.company).showVat) {
    if (s.vat.available) {
      line(`TVA collectee (${s.vat.basis}) : ${formatMoney(s.vat.collectedCents)}`)
      line(`TVA deductible estimee : ${formatMoney(s.vat.deductibleCents)}  (a verifier : ${formatMoney(s.vat.toVerifyDeductibleCents)})`)
      line(`TVA estimee a reverser : ${formatMoney(s.vat.toPayCents)}`, 10, true)
    } else line(s.vat.reason ?? 'Estimation de TVA indisponible.')
  } else line('Non assujetti a la TVA.')
  if (s.contributions.available) line(`Cotisations estimees : ${formatMoney(s.contributions.amountCents)} (${s.contributions.ratePct} % de ${formatMoney(s.contributions.baseCents)})${s.contributions.needsConfirmation ? ' — taux indicatif' : ''}`)
  y += 3
  line(`Elements non resolus (${s.unresolved.length})`, 13, true, 8)
  if (!s.unresolved.length) line('Aucun.')
  for (const u of s.unresolved.slice(0, 80)) line(`- ${u.kind} : ${u.label}`, 9, false, 5)
  if (s.unresolved.length > 80) line(`... et ${s.unresolved.length - 80} autres (voir elements_non_resolus.csv)`, 9)
  return doc.output('arraybuffer')
}

/** PDF de remplacement pour un document fictif (mode démonstration) : aucune donnée réelle. */
export function placeholderDocPdf(d: DocumentRecord): ArrayBuffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const e = d.extraction
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(strip('DOCUMENT FICTIF — DEMONSTRATION'), 18, 24)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11)
  const rows = [`Fichier : ${d.name}`, `Tiers : ${e?.supplierName ?? e?.customerName ?? '-'}`, `Numero : ${e?.invoiceNumber ?? '-'}`, `Date : ${e?.issueDate ?? '-'}`, `HT : ${formatMoney(e?.totalHtCents ?? null)}  TVA : ${formatMoney(e?.vatCents ?? null)}  TTC : ${formatMoney(e?.totalTtcCents ?? null)}`]
  rows.forEach((r, i) => doc.text(strip(r), 18, 40 + i * 8))
  return doc.output('arraybuffer')
}

export interface PackOptions { getFile?: (d: DocumentRecord) => Promise<Blob | ArrayBuffer | null> }

export async function buildAccountantZip(data: AppData, period: Period, now: string, opts: PackOptions = {}): Promise<Uint8Array> {
  const zip = new JSZip()
  for (const [name, content] of Object.entries(buildCsvFiles(data, period, now))) zip.file(name, content)
  zip.file('rapport_recapitulatif.pdf', buildSummaryPdf(data, period, now))
  const inPeriodInvoices = data.invoices.filter((i) => inPeriod(i.issueDate, period))
  const docIds = new Set(inPeriodInvoices.map((i) => i.documentId).filter(Boolean))
  const missingFiles: string[] = []
  for (const d of data.documents) {
    if (!docIds.has(d.id)) continue
    const inv = data.invoices.find((i) => i.documentId === d.id)
    const folder = inv?.direction === 'sale' ? 'documents/ventes' : 'documents/achats'
    const safe = d.name.replace(/[^\w.\-]+/g, '_')
    let content: Blob | ArrayBuffer | null = null
    if (d.demo) content = placeholderDocPdf(d)
    else if (opts.getFile) { try { content = await opts.getFile(d) } catch { content = null } }
    if (content) zip.file(`${folder}/${safe}`, content)
    else missingFiles.push(d.name)
  }
  zip.file('LISEZ-MOI.txt', [
    'Dossier de préparation comptable généré par l\'application.',
    `Période : ${period.label} ${period.from ? `(${period.from} → ${period.to})` : ''}`,
    'Ce dossier est un document de travail : ce n\'est PAS un FEC réglementaire ni une comptabilité certifiée.',
    'Les montants de TVA et de cotisations sont des estimations à valider avec votre expert-comptable.',
    'CSV : séparateur « ; », encodage UTF-8 avec BOM, décimale « , ».',
    ...(missingFiles.length ? ['', 'Fichiers originaux non inclus :', ...missingFiles.map((m) => ` - ${m}`)] : []),
  ].join('\r\n'))
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
