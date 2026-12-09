import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Moon, RotateCcw, Sun, Trash2 } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import type { Activity, CompanyProfile, LegalStatus, TaxRegime, VatBasis, VatRegime } from '../domain/types.ts'
import { DEFAULT_MATCH_CONFIG } from '../domain/types.ts'
import { Button, Card, CardHeader, ConfirmButton, Field, Input, Notice, Select } from '../components/ui.tsx'
import { AmountInput } from '../components/AmountInput.tsx'
import { PageHeader } from '../components/format.tsx'
import { useTheme } from '../components/AppShell.tsx'
import { download, fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

const LEGAL: [LegalStatus, string][] = [['micro_entrepreneur', 'Micro-entrepreneur'], ['ei', 'Entreprise individuelle (EI)'], ['eurl', 'EURL'], ['sasu', 'SASU'], ['sarl', 'SARL'], ['sas', 'SAS'], ['association', 'Association'], ['other', 'Autre']]
const ACTIVITY: [Activity, string][] = [['prestation_services', 'Prestation de services'], ['liberal', 'Profession libérale'], ['vente_marchandises', 'Vente de marchandises'], ['artisan', 'Artisanat'], ['autre', 'Autre']]

export default function Settings() {
  const { data, state, store } = useApp()
  const nav = useNavigate()
  const { dark, toggle } = useTheme()
  const c = data.company
  const [rate, setRate] = useState(data.settings.contributionRateOverride?.toString().replace('.', ',') ?? '')
  const [busy, setBusy] = useState(false)
  const p = (patch: Partial<CompanyProfile>) => store.patchCompany(patch)
  const m = data.settings.match
  const bank = data.accounts.find((a) => a.kind === 'bank')
  const rateNum = rate.trim() === '' ? null : Number(rate.replace(',', '.'))
  const rateOk = rateNum === null || (Number.isFinite(rateNum) && rateNum >= 0 && rateNum <= 100)

  return (
    <div className="fade-up space-y-6">
      <PageHeader title="Paramètres" subtitle="Profil, règles de rapprochement, données personnelles." />
      {state.mode === 'demo' && <Notice tone="info">Mode démonstration : données fictives, modifications locales à votre navigateur.</Notice>}
      {c && (
        <Card>
          <CardHeader title="Profil de l'entreprise" subtitle="Ces choix adaptent les écrans et les estimations. Rien n'est déduit de votre statut." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Prénom"><Input value={c.firstName} onChange={(e) => p({ firstName: e.target.value })} /></Field>
            <Field label="Nom"><Input value={c.lastName} onChange={(e) => p({ lastName: e.target.value })} /></Field>
            <Field label="Entreprise" className="sm:col-span-2"><Input value={c.companyName} onChange={(e) => p({ companyName: e.target.value })} /></Field>
            <Field label="Statut juridique"><Select value={c.legalStatus} onChange={(e) => p({ legalStatus: e.target.value as LegalStatus })}>{LEGAL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Régime fiscal"><Select value={c.taxRegime} onChange={(e) => p({ taxRegime: e.target.value as TaxRegime })}><option value="unknown">Je ne sais pas</option><option value="micro">Régime micro</option><option value="reel_simplifie">Réel simplifié</option><option value="reel_normal">Réel normal</option></Select></Field>
            <Field label="Activité"><Select value={c.activity} onChange={(e) => p({ activity: e.target.value as Activity })}>{ACTIVITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Assujetti à la TVA"><Select value={c.vatSubject ? 'yes' : 'no'} onChange={(e) => { const y = e.target.value === 'yes'; p({ vatSubject: y, vatRegime: y ? (c.vatRegime && c.vatRegime !== 'franchise' ? c.vatRegime : 'unknown') : 'franchise' }) }}><option value="no">Non (franchise en base)</option><option value="yes">Oui</option></Select></Field>
            {c.vatSubject && <>
              <Field label="Régime de TVA"><Select value={c.vatRegime ?? 'unknown'} onChange={(e) => p({ vatRegime: e.target.value as VatRegime })}><option value="unknown">Je ne sais pas</option><option value="reel_simplifie">Réel simplifié</option><option value="reel_normal">Réel normal</option></Select></Field>
              <Field label="TVA sur les…"><Select value={c.vatBasis} onChange={(e) => p({ vatBasis: e.target.value as VatBasis })}><option value="unknown">Je ne sais pas</option><option value="encaissements">Encaissements</option><option value="debits">Débits</option></Select></Field>
            </>}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Solde bancaire" subtitle="Sans solde d'ouverture, le solde n'est pas affiché : je ne l'invente pas." />
        <div className="p-5">
          {bank ? <Field label="Solde d'ouverture du compte (avant le premier import)"><AmountInput cents={bank.openingBalanceCents} onChange={(v) => store.setAccountBalance(bank.id, v)} aria-label="Solde d'ouverture" /></Field> : <p className="text-sm text-muted">Importez d'abord un relevé bancaire.</p>}
        </div>
      </Card>

      <Card>
        <CardHeader title="Règles de rapprochement" subtitle="Seuils du moteur. Plus un seuil est élevé, plus il vous demandera de valider." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label={`Confirmation automatique (score ≥ ${m.autoConfirmScore})`} hint="Toujours limitée aux montants exacts avec référence de facture."><input type="range" min={85} max={100} value={m.autoConfirmScore} onChange={(e) => store.setSettings({ match: { ...m, autoConfirmScore: +e.target.value } })} className="w-full" aria-label="Seuil de confirmation automatique" /></Field>
          <Field label={`Proposition à valider (score ≥ ${m.proposeScore})`}><input type="range" min={40} max={90} value={m.proposeScore} onChange={(e) => store.setSettings({ match: { ...m, proposeScore: +e.target.value } })} className="w-full" aria-label="Seuil de proposition" /></Field>
          <div className="sm:col-span-2"><Button variant="ghost" size="sm" onClick={() => store.setSettings({ match: DEFAULT_MATCH_CONFIG })}><RotateCcw className="h-3.5 w-3.5" />Valeurs par défaut</Button></div>
        </div>
      </Card>

      {c && (c.legalStatus === 'micro_entrepreneur' || c.legalStatus === 'ei') && (
        <Card>
          <CardHeader title="Taux de cotisations" subtitle="Remplace le taux indicatif fourni avec l'application." />
          <div className="flex flex-wrap items-end gap-3 p-5">
            <Field label="Taux (%)" hint={rateOk ? 'Laissez vide pour utiliser le taux indicatif.' : 'Entrez un nombre entre 0 et 100.'}><Input inputMode="decimal" className="w-32" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
            <Button disabled={!rateOk} onClick={() => { store.setSettings({ contributionRateOverride: rateNum }); toast('Taux enregistré') }}>Enregistrer</Button>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Apparence" />
        <div className="p-5"><Button variant="secondary" onClick={toggle}>{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{dark ? 'Mode clair' : 'Mode sombre'}</Button></div>
      </Card>

      <Card>
        <CardHeader title="Vos données (RGPD)" subtitle={state.mode === 'live' ? 'Export complet et suppression définitive de votre espace.' : 'Vos données restent dans ce navigateur.'} />
        <div className="flex flex-wrap gap-2 p-5">
          <Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); try { download(`clairo_donnees_${state.today}.json`, await store.exportAllData(), 'application/json') } catch { toast('Export impossible') } finally { setBusy(false) } }}><Download className="h-4 w-4" />Exporter mes données</Button>
          {state.mode === 'demo' && <ConfirmButton label="Réinitialiser la démo" confirmLabel="Confirmer" icon={<RotateCcw className="h-3.5 w-3.5" />} onConfirm={() => { store.resetDemo(); toast('Démo réinitialisée') }} />}
          <ConfirmButton variant="danger" label="Supprimer toutes mes données" confirmLabel="Oui, tout supprimer" icon={<Trash2 className="h-3.5 w-3.5" />} onConfirm={async () => { try { await store.deleteEverything(); nav('/') } catch { toast('Suppression impossible : réessayez.') } }} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Journal d'activité" subtitle="Les 15 dernières actions sensibles." />
        {data.audit.length === 0 ? <p className="p-5 text-sm text-muted">Aucune action enregistrée.</p> : (
          <ul className="divide-y divide-border text-sm">{data.audit.slice(0, 15).map((a) => <li key={a.id} className="flex justify-between gap-3 px-5 py-2"><span>{a.action} · {a.entity}{a.detail ? ` — ${a.detail}` : ''}</span><span className="text-muted">{fmtDate(a.at)}</span></li>)}</ul>
        )}
      </Card>
    </div>
  )
}
