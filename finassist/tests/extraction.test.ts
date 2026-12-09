import { describe, expect, it } from 'vitest'
import { AiExtractionSchema, checkExtraction, findDuplicateDocument, parseAiOutput, parseInvoiceText } from '../src/domain/extraction.ts'
import { z } from 'zod'

const ai = (o: Record<string, unknown> = {}) => JSON.stringify({
  document_type: 'purchase_invoice', supplier_name: 'ACME SAS', customer_name: 'Studio', invoice_number: 'A-100', issue_date: '2026-05-02', due_date: '2026-06-01',
  total_ht: 100, total_ttc: 120, vat_amount: 20, vat_rate: 20, vat_breakdown: [], currency: 'eur', suggested_category: 'software', payment_method: null,
  payment_reference: null, vat_number: null, confidence: 0.93, notes: null, ...o,
})

describe('Extraction IA (schéma + contrôles)', () => {
  it('extrait une facture simple et convertit en centimes', () => {
    const r = parseAiOutput(ai())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.extraction.totalTtcCents).toBe(12000)
    expect(r.extraction.currency).toBe('EUR')
    expect(checkExtraction(r.extraction).needsReview).toBe(false)
  })

  it('gère plusieurs taux de TVA et vérifie leur cohérence', () => {
    const r = parseAiOutput(ai({ vat_rate: null, total_ht: 42.92, vat_amount: 5.58, total_ttc: 48.5, vat_breakdown: [{ rate: 10, base: 30, vat: 3 }, { rate: 20, base: 12.92, vat: 2.58 }] }))
    expect(r.ok && r.extraction.vatBreakdown).toHaveLength(2)
    if (r.ok) expect(checkExtraction(r.extraction).issues).toEqual([])
    const bad = parseAiOutput(ai({ vat_breakdown: [{ rate: 10, base: 30, vat: 3 }, { rate: 20, base: 12.92, vat: 9 }], vat_amount: 5.58, total_ht: 42.92, total_ttc: 48.5 }))
    if (bad.ok) expect(checkExtraction(bad.extraction).issues.join()).toMatch(/somme des TVA/)
  })

  it('une facture illisible reste en « à vérifier », sans rien inventer', () => {
    const r = parseAiOutput(ai({ document_type: 'unknown', supplier_name: null, customer_name: null, invoice_number: null, issue_date: null, due_date: null, total_ht: null, total_ttc: null, vat_amount: null, vat_rate: null, currency: null, confidence: 0.08 }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.extraction.totalTtcCents).toBeNull()
    const c = checkExtraction(r.extraction)
    expect(c.needsReview).toBe(true)
    expect(c.issues).toContain('Confiance faible de la lecture')
  })

  it('signale les informations manquantes et rejette une date invalide', () => {
    const r = parseAiOutput(ai({ issue_date: '2026-13-45', total_ttc: null }))
    expect(r.ok && r.extraction.issueDate).toBeNull()
    if (r.ok) expect(checkExtraction(r.extraction).issues).toEqual(expect.arrayContaining(['Montant TTC manquant', 'Date d\'émission manquante']))
  })

  it('refuse une sortie non conforme au schéma (ex. injection de champs / texte libre)', () => {
    expect(parseAiOutput('Voici la facture : 120 €').ok).toBe(false)
    expect(parseAiOutput(ai({ confidence: 7 })).ok).toBe(false)
    expect(parseAiOutput(JSON.stringify({ document_type: 'purchase_invoice' })).ok).toBe(false)
  })

  it('le schéma se convertit en JSON Schema strict pour l\'API (tous champs requis)', () => {
    const js = z.toJSONSchema(AiExtractionSchema) as { required: string[]; additionalProperties: boolean }
    expect(js.additionalProperties).toBe(false)
    expect(js.required).toContain('total_ttc')
  })

  it('l\'extracteur local ne remplit que ce qu\'il trouve', () => {
    const e = parseInvoiceText('Boulangerie Test\nFacture n° FA-2026-12\nDate : 03/05/2026\nTotal HT : 100,00 €\nTVA 20% : 20,00 €\nTotal TTC : 120,00 €')
    expect(e.totalTtcCents).toBe(12000)
    expect(e.invoiceNumber).toBe('FA-2026-12')
    expect(e.issueDate).toBe('2026-05-03')
    expect(e.dueDate).toBeNull()
    const none = parseInvoiceText('lorem ipsum')
    expect(none.totalTtcCents).toBeNull()
    expect(none.confidence).toBeLessThan(0.3)
  })

  it('une facture importée deux fois est détectée (même fichier ou même numéro)', () => {
    const a = parseAiOutput(ai()); const b = parseAiOutput(ai())
    if (!a.ok || !b.ok) throw new Error('parse')
    expect(findDuplicateDocument({ contentHash: 'h1', extraction: null }, [{ id: 'd1', contentHash: 'h1', extraction: null }])).toBe('d1')
    expect(findDuplicateDocument({ contentHash: 'h2', extraction: a.extraction }, [{ id: 'd2', contentHash: 'x', extraction: b.extraction }])).toBe('d2')
    expect(findDuplicateDocument({ contentHash: 'h3', extraction: a.extraction }, [{ id: 'd3', contentHash: 'x', extraction: { ...b.extraction, invoiceNumber: 'Z-9' } }])).toBeNull()
  })
})
