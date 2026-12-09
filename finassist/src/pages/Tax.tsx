import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Landmark } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { resolvePeriod, type PeriodKey } from '../domain/dates.ts'
import { estimateContributions, estimateVat, featuresFor, resolveRule } from '../domain/tax.ts'
import { Badge, Card, CardHeader, EmptyState, Notice, Select } from '../components/ui.tsx'
import { Money, PageHeader } from '../components/format.tsx'

const PERIODS: [PeriodKey, string][] = [['this_month', 'Ce mois-ci'], ['last_month', 'Mois dernier'], ['quarter', 'Ce trimestre'], ['year', 'Cette année']]

export default function Tax() {
  const { data, state } = useApp()
  const [pk, setPk] = useState<PeriodKey>('quarter')
  const period = useMemo(() => resolvePeriod(pk, state.today), [pk, state.today])
  const f = featuresFor(data.company)
  const vat = useMemo(() => estimateVat(data, period), [data, period])
  const con = useMemo(() => estimateContributions(data, period, state.today), [data, period, state.today])
  const rule = data.company ? resolveRule(data.company, period.to ?? state.today) : null
  return (
    <div className="fade-up space-y-6">
      <PageHeader title={f.vatLabel} subtitle="Estimations indicatives calculées à partir de vos documents validés. Ce n'est ni une déclaration ni un conseil fiscal."
        actions={<Select aria-label="Période" value={pk} onChange={(e) => setPk(e.target.value as PeriodKey)} className="w-44">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>} />
      <Notice tone="warning">Estimation — à vérifier avec votre comptable. Seuls les documents validés et rapprochés sont pris en compte.</Notice>
      {!f.showVat && !f.showContributions && <Card><EmptyState icon={<Landmark className="h-6 w-6" />} title="Rien à estimer pour votre profil" text="Vous n'êtes pas assujetti à la TVA et aucune règle de cotisations fiable n'existe pour votre statut. Complétez votre profil dans Paramètres si cela change." /></Card>}
      {f.showVat && (
        <Card>
          <CardHeader title="TVA" subtitle={`Période : ${period.label}`} action={vat.available ? <Badge tone="info">Sur {vat.basis === 'debits' ? 'les débits' : 'les encaissements'}</Badge> : undefined} />
          <div className="p-5">
            {!vat.available ? <p className="text-sm text-muted">Estimation indisponible. {vat.reason}</p> : (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div><p className="text-sm text-muted">TVA collectée</p><Money cents={vat.collectedCents} className="text-xl font-semibold" /></div>
                  <div><p className="text-sm text-muted">TVA déductible (validée)</p><Money cents={vat.deductibleCents} className="text-xl font-semibold" /></div>
                  <div><p className="text-sm text-muted">TVA estimative à reverser</p><Money cents={vat.toPayCents} className="text-xl font-semibold" /></div>
                </div>
                {vat.toVerifyDeductibleCents > 0 && <p className="mt-4 text-sm text-warning">+ <Money cents={vat.toVerifyDeductibleCents} /> de TVA à vérifier, exclue du calcul.</p>}
                {vat.docsToVerify.length > 0 && <ul className="mt-2 space-y-1 text-sm text-muted">{vat.docsToVerify.map((d) => <li key={d.invoiceId}>• {d.label} — {d.reason}</li>)}</ul>}
                <ul className="mt-4 space-y-1 text-xs text-muted">{vat.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
              </>
            )}
          </div>
        </Card>
      )}
      {f.showContributions && (
        <Card>
          <CardHeader title="Cotisations sociales (estimation)" subtitle={`Période : ${period.label}`} />
          <div className="p-5 text-sm">
            {!con.available ? <p className="text-muted">Estimation indisponible. {con.reason}</p> : (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div><p className="text-muted">Chiffre d'affaires encaissé</p><Money cents={con.baseCents} className="text-xl font-semibold" /></div>
                  <div><p className="text-muted">Taux appliqué</p><p className="text-xl font-semibold">{con.ratePct} %</p></div>
                  <div><p className="text-muted">Cotisations estimées</p><Money cents={con.amountCents} className="text-xl font-semibold" /></div>
                </div>
                <p className="mt-3 text-xs text-muted">{rule?.label}. {con.needsConfirmation ? 'Taux indicatif à confirmer : vous pouvez le modifier dans Paramètres.' : 'Taux défini par vous.'}</p>
              </>
            )}
            <p className="mt-3 text-xs text-muted">Pas de calcul d'impôt sur le revenu ni de cotisation minimale. Modifier le taux : <Link className="underline" to="/app/parametres">Paramètres</Link>.</p>
          </div>
        </Card>
      )}
    </div>
  )
}
