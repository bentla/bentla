import { describe, expect, it } from 'vitest'
import { navFor } from '../src/lib/nav.ts'
import { featuresFor, estimateVat } from '../src/domain/tax.ts'
import { DEMO_COMPANY } from '../src/demo/demoData.ts'
import { emptyData, type CompanyProfile } from '../src/domain/types.ts'
import { resolvePeriod } from '../src/domain/dates.ts'

const base: CompanyProfile = { ...DEMO_COMPANY }
describe('Navigation adaptée au profil', () => {
  it('profil TVA : 10 espaces', () => expect(navFor(base)).toHaveLength(10))
  it('franchise en base, régime non micro : rubrique fiscale masquée (rien à afficher)', () => {
    const c = { ...base, vatSubject: false, vatRegime: 'franchise' as const, legalStatus: 'sasu' as const }
    expect(navFor(c).map((n) => n.key)).not.toContain('tax')
  })
  it('micro-entrepreneur sans TVA : rubrique « charges »', () => {
    const c: CompanyProfile = { ...base, vatSubject: false, vatRegime: 'franchise', legalStatus: 'micro_entrepreneur', taxRegime: 'micro' }
    expect(featuresFor(c).showVat).toBe(false)
    const t = navFor(c).find((n) => n.key === 'tax')
    expect(t?.label).toMatch(/charges/i); expect(t?.label).not.toMatch(/TVA/)
  })
  it('utilisateur non assujetti : aucune TVA estimée', () => {
    const d = { ...emptyData(), company: { ...base, vatSubject: false, vatRegime: 'franchise' as const } }
    const v = estimateVat(d, resolvePeriod('year', '2026-06-01'))
    expect(v.available).toBe(false); expect(v.toPayCents).toBe(0)
  })
})
