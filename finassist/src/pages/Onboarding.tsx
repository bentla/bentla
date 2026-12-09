import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import type { AccountantState, Activity, CompanyProfile, Goal, LegalStatus, TaxRegime, VatBasis, VatRegime } from '../domain/types.ts'
import { Button, Card, Field, Input, Notice, Progress, Select } from '../components/ui.tsx'
import { Logo } from '../components/Logo.tsx'
import { cn } from '../lib/utils.ts'

const LEGAL: [LegalStatus, string][] = [['micro_entrepreneur', 'Micro-entrepreneur'], ['ei', 'Entreprise individuelle (EI)'], ['eurl', 'EURL'], ['sasu', 'SASU'], ['sarl', 'SARL'], ['sas', 'SAS'], ['association', 'Association'], ['other', 'Autre']]
const ACTIVITY: [Activity, string][] = [['prestation_services', 'Prestation de services'], ['liberal', 'Profession libérale'], ['vente_marchandises', 'Vente de marchandises'], ['artisan', 'Artisanat'], ['autre', 'Autre']]
const GOALS: [Goal, string][] = [['time', 'Gagner du temps sur mon administratif'], ['expenses', 'Suivre mes dépenses'], ['invoices', 'Retrouver mes factures'], ['client_payments', 'Suivre mes paiements clients'], ['charges', 'Anticiper mes charges'], ['accountant', 'Préparer mes documents pour mon comptable']]
const COUNTRIES: [string, string][] = [['FR', 'France'], ['BE', 'Belgique'], ['CH', 'Suisse'], ['LU', 'Luxembourg'], ['CA', 'Canada'], ['XX', 'Autre pays']]

export default function Onboarding() {
  const { data, store } = useApp()
  const [step, setStep] = useState(0)
  const [p, setP] = useState<CompanyProfile>({
    firstName: data.company?.firstName ?? '', lastName: data.company?.lastName ?? '', companyName: data.company?.companyName ?? '', country: 'FR',
    legalStatus: 'micro_entrepreneur', taxRegime: 'unknown', activity: 'prestation_services', vatSubject: false, vatRegime: null, vatBasis: 'unknown', hasAccountant: 'no', goal: 'time', onboarded: false,
  })
  const [vatAnswer, setVatAnswer] = useState<'yes' | 'no' | 'unknown' | ''>('')
  const set = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) => setP((x) => ({ ...x, [k]: v }))
  const steps = ['Vous', 'Votre activité', 'TVA', 'Vos objectifs']

  const canNext = [
    p.firstName.trim() && p.lastName.trim() && p.companyName.trim(),
    true,
    vatAnswer !== '' && (vatAnswer !== 'yes' || (p.vatRegime && p.vatRegime !== 'franchise')),
    true,
  ][step]

  function finish() {
    const vatSubject = vatAnswer !== 'no'
    store.setCompany({ ...p, vatSubject, vatRegime: vatAnswer === 'no' ? 'franchise' : vatAnswer === 'unknown' ? 'unknown' : p.vatRegime, onboarded: true })
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-10">
      <Logo className="mb-6" />
      <Progress value={((step + 1) / steps.length) * 100} tone="info" />
      <p className="mt-2 text-xs text-muted">Étape {step + 1} sur {steps.length} — {steps[step]}</p>
      <Card className="fade-up mt-4 p-6" key={step}>
        {step === 0 && (
          <div className="space-y-4">
            <h1 className="text-xl font-semibold tracking-tight">Faisons connaissance</h1>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prénom"><Input value={p.firstName} onChange={(e) => set('firstName', e.target.value)} autoComplete="given-name" /></Field>
              <Field label="Nom"><Input value={p.lastName} onChange={(e) => set('lastName', e.target.value)} autoComplete="family-name" /></Field>
            </div>
            <Field label="Nom de l'entreprise"><Input value={p.companyName} onChange={(e) => set('companyName', e.target.value)} /></Field>
            <Field label="Pays"><Select value={p.country} onChange={(e) => set('country', e.target.value)}>{COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            {p.country !== 'FR' && <Notice tone="warning">Les estimations de TVA et de charges ne sont disponibles que pour la France. Les autres fonctions restent utilisables.</Notice>}
          </div>
        )}
        {step === 1 && (
          <div className="space-y-4">
            <h1 className="text-xl font-semibold tracking-tight">Votre activité</h1>
            <Field label="Statut juridique"><Select value={p.legalStatus} onChange={(e) => set('legalStatus', e.target.value as LegalStatus)}>{LEGAL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Régime fiscal" hint="Nous ne le déduisons pas de votre statut : c'est vous qui le choisissez (ou « je ne sais pas »).">
              <Select value={p.taxRegime} onChange={(e) => set('taxRegime', e.target.value as TaxRegime)}>
                <option value="unknown">Je ne sais pas</option><option value="micro">Régime micro</option><option value="reel_simplifie">Réel simplifié</option><option value="reel_normal">Réel normal</option>
              </Select>
            </Field>
            <Field label="Activité professionnelle"><Select value={p.activity} onChange={(e) => set('activity', e.target.value as Activity)}>{ACTIVITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-4">
            <h1 className="text-xl font-semibold tracking-tight">Êtes-vous assujetti à la TVA ?</h1>
            <div role="radiogroup" aria-label="Assujettissement à la TVA" className="grid gap-2">
              {([['yes', 'Oui, je facture de la TVA'], ['no', 'Non (franchise en base de TVA)'], ['unknown', 'Je ne sais pas']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={vatAnswer === v} onClick={() => { setVatAnswer(v); if (v !== 'yes') { set('vatRegime', null); set('vatBasis', 'unknown') } }}
                  className={cn('flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm', vatAnswer === v ? 'border-accent bg-accent-soft' : 'border-border hover:bg-surface-2')}>{l}{vatAnswer === v && <Check className="h-4 w-4 text-accent" />}</button>
              ))}
            </div>
            {vatAnswer === 'yes' && (
              <>
                <Field label="Régime de TVA"><Select value={p.vatRegime ?? ''} onChange={(e) => set('vatRegime', (e.target.value || null) as VatRegime | null)}>
                  <option value="">Choisir…</option><option value="reel_simplifie">Réel simplifié</option><option value="reel_normal">Réel normal</option><option value="unknown">Je ne sais pas</option>
                </Select></Field>
                <Field label="TVA sur les…" hint="Détermine quand la TVA est due. Si vous ne savez pas, nous le signalerons dans les estimations.">
                  <Select value={p.vatBasis} onChange={(e) => set('vatBasis', e.target.value as VatBasis)}><option value="unknown">Je ne sais pas</option><option value="encaissements">Encaissements</option><option value="debits">Débits (factures émises)</option></Select>
                </Field>
              </>
            )}
            {vatAnswer === 'no' && <Notice tone="info">Parfait : nous masquerons les écrans de TVA et ne calculerons que vos charges.</Notice>}
          </div>
        )}
        {step === 3 && (
          <div className="space-y-4">
            <h1 className="text-xl font-semibold tracking-tight">Dernières questions</h1>
            <Field label="Avez-vous un expert-comptable ?"><Select value={p.hasAccountant} onChange={(e) => set('hasAccountant', e.target.value as AccountantState)}><option value="yes">Oui</option><option value="no">Non</option><option value="soon">Bientôt</option></Select></Field>
            <fieldset><legend className="mb-1.5 text-sm font-medium">Votre objectif principal</legend>
              <div className="grid gap-2">{GOALS.map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={p.goal === v} onClick={() => set('goal', v)} className={cn('flex items-center justify-between rounded-lg border px-4 py-2.5 text-left text-sm', p.goal === v ? 'border-accent bg-accent-soft' : 'border-border hover:bg-surface-2')}>{l}{p.goal === v && <Check className="h-4 w-4 text-accent" />}</button>
              ))}</div>
            </fieldset>
          </div>
        )}
        <div className="mt-6 flex justify-between">
          <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={step === 0}><ArrowLeft className="h-4 w-4" />Retour</Button>
          {step < steps.length - 1
            ? <Button onClick={() => setStep(step + 1)} disabled={!canNext}>Continuer<ArrowRight className="h-4 w-4" /></Button>
            : <Button onClick={finish}>Accéder à mon espace<Check className="h-4 w-4" /></Button>}
        </div>
      </Card>
    </div>
  )
}
