import type { CompanyProfile } from '../domain/types.ts'
import { featuresFor } from '../domain/tax.ts'

export interface NavItem { to: string; label: string; icon: string; key: string }

/** Navigation adaptée au profil : seules les rubriques pertinentes sont proposées. */
export function navFor(company: CompanyProfile | null): NavItem[] {
  const f = featuresFor(company)
  const items: NavItem[] = [
    { key: 'overview', to: '/app', label: 'Vue d\'ensemble', icon: 'LayoutDashboard' },
    { key: 'assistant', to: '/app/assistant', label: 'Assistant IA', icon: 'Sparkles' },
    { key: 'documents', to: '/app/documents', label: 'Documents', icon: 'FileText' },
    { key: 'transactions', to: '/app/transactions', label: 'Transactions', icon: 'ArrowLeftRight' },
    { key: 'reconciliation', to: '/app/rapprochements', label: 'Rapprochements', icon: 'GitMerge' },
    { key: 'invoices', to: '/app/factures-clients', label: 'Factures clients', icon: 'Receipt' },
    { key: 'reminders', to: '/app/relances', label: 'Relances', icon: 'BellRing' },
  ]
  // La rubrique fiscale n'apparaît que si elle a un contenu pour ce profil ; son nom s'adapte (« Charges » si pas de TVA).
  if (f.showVat || f.showContributions || !company) items.push({ key: 'tax', to: '/app/tva-charges', label: f.vatLabel, icon: 'Landmark' })
  items.push({ key: 'reports', to: '/app/rapports', label: 'Rapports', icon: 'FileBarChart' }, { key: 'settings', to: '/app/parametres', label: 'Paramètres', icon: 'Settings' })
  return items
}
