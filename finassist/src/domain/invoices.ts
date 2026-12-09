import type { DocumentRecord, Extraction, Invoice } from './types.ts'
import { uid } from './text.ts'
import { checkExtraction } from './extraction.ts'

/** Crée la facture correspondant à un document validé. Un type « reçu/achat » devient une facture fournisseur ; « vente » une facture client. */
export function invoiceFromExtraction(doc: DocumentRecord, e: Extraction, now: string, existingId?: string | null): Invoice | null {
  if (e.documentType === 'other' || e.documentType === 'unknown') return null
  const sale = e.documentType === 'sales_invoice'
  const party = (sale ? e.customerName : e.supplierName) ?? (sale ? e.supplierName : e.customerName)
  let ttc = e.totalTtcCents
  let ht = e.totalHtCents; let vat = e.vatCents
  const credit = e.documentType === 'credit_note'
  if (credit) { ttc = ttc === null ? null : -Math.abs(ttc); ht = ht === null ? null : -Math.abs(ht); vat = vat === null ? null : -Math.abs(vat) }
  return {
    id: existingId ?? uid('inv'), direction: sale ? 'sale' : 'purchase', number: e.invoiceNumber, partyName: party ?? 'Tiers inconnu', vatNumber: e.vatNumber,
    issueDate: e.issueDate, dueDate: e.dueDate, totalHtCents: ht, vatCents: vat, totalTtcCents: ttc, currency: e.currency ?? 'EUR',
    vatBreakdown: e.vatBreakdown, category: e.suggestedCategory ?? 'uncategorized', documentId: doc.id, cancelled: false, paymentReference: e.paymentReference, createdAt: now,
  }
}

/** Statut suggéré après analyse : « À vérifier » dès qu'un contrôle déterministe échoue. */
export const statusAfterAnalysis = (e: Extraction): 'analyzed' | 'needs_review' => (checkExtraction(e).needsReview ? 'needs_review' : 'analyzed')
