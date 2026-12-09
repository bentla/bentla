import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowRight, CheckCircle2, FileUp, Info, Sparkles, X } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { buildDashboard, buildSummary, type Dashboard } from '../domain/kpis.ts'
import { resolvePeriod, type PeriodKey } from '../domain/dates.ts'
import { estimateVat, featuresFor } from '../domain/tax.ts'
import { formatMoney } from '../domain/money.ts'
import { Badge, Button, Card, CardHeader, EmptyState, Select } from '../components/ui.tsx'
import { Money, PageHeader } from '../components/format.tsx'
import { cn } from '../lib/utils.ts'

const PERIODS: [PeriodKey, string][] = [['this_month', 'Ce mois-ci'], ['last_month', 'Mois dernier'], ['quarter', 'Ce trimestre'], ['year', 'Cette année'], ['all', 'Tout']]
const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)']
const eurShort = (c: number) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(c / 100) + ' €'

interface Tile { key: string; label: string; value: React.ReactNode; sub?: string; caveat?: string; to?: string; tone?: 'danger' | 'warning' | 'success'; goal?: string }

export default function Overview() {
  const { state, data } = useApp()
  const nav = useNavigate()
  const [pk, setPk] = useState<PeriodKey>('quarter')
  const period = useMemo(() => resolvePeriod(pk, state.today), [pk, state.today])
  const d = useMemo(() => buildDashboard(data, period, state.today), [data, period, state.today])
  const f = featuresFor(data.company)
  const vat = useMemo(() => (f.showVat ? estimateVat(data, resolvePeriod('quarter', state.today)) : null), [data, f.showVat, state.today])
  const isEmpty = data.transactions.length === 0 && data.documents.length === 0

  const tiles: Tile[] = [
    { key: 'received', label: 'Recettes encaissées', value: <Money cents={d.receivedCents.value} />, caveat: d.receivedCents.caveat, goal: 'time' },
    { key: 'spent', label: 'Dépenses professionnelles', value: <Money cents={d.spentCents.value} />, sub: d.feesCents ? `dont ${formatMoney(d.feesCents)} de frais de paiement` : undefined, caveat: d.spentCents.caveat, goal: 'expenses' },
    { key: 'balance', label: 'Solde bancaire', value: d.bankBalanceCents.value === null ? <span className="text-base font-medium text-muted">Non renseigné</span> : <Money cents={d.bankBalanceCents.value} />, caveat: d.bankBalanceCents.caveat, to: d.bankBalanceCents.value === null ? '/app/parametres' : undefined },
    { key: 'unpaid', label: 'Factures clients impayées', value: <Money cents={d.unpaidCents.value} />, sub: `${d.unpaidCount} facture${d.unpaidCount > 1 ? 's' : ''} • ${d.overdueCount} en retard`, caveat: d.unpaidCents.caveat, to: '/app/factures-clients', tone: (d.overdueCount ? 'danger' : undefined) as Tile['tone'], goal: 'client_payments' },
    { key: 'missing', label: 'Justificatifs manquants', value: d.missingReceipts, to: '/app/rapprochements?tab=manquants', tone: (d.missingReceipts ? 'warning' : 'success') as Tile['tone'], goal: 'invoices' },
    ...(vat ? [{ key: 'vat', label: 'TVA estimative à reverser', value: vat.available ? <Money cents={vat.toPayCents} /> : <span className="text-base font-medium text-muted">Indisponible</span>, sub: vat.available ? 'Trimestre en cours' : undefined, caveat: vat.available ? 'Estimation — à vérifier' : vat.reason, to: '/app/tva-charges', goal: 'charges' } as Tile] : []),
    { key: 'review', label: 'Transactions à vérifier', value: d.toReview, to: '/app/rapprochements', tone: (d.toReview ? 'warning' : 'success') as Tile['tone'] },
    { key: 'rate', label: 'Taux de rapprochement', value: d.reconciliationRate.value === null ? '—' : `${d.reconciliationRate.value} %`, sub: 'Dépenses avec justificatif confirmé', caveat: d.reconciliationRate.caveat, to: '/app/rapprochements', goal: 'accountant' },
  ].sort((a, b) => (a.goal === data.company?.goal ? -1 : 0) - (b.goal === data.company?.goal ? -1 : 0))

  const summary = buildSummary(d, period.label)
  const hasChartData = d.monthly.some((m) => m.income || m.expenses)
  const treasury = d.monthly.filter((m) => m.balance !== null)

  return (
    <div className="fade-up">
      <PageHeader
        title={`Bonjour${data.company?.firstName ? ` ${data.company.firstName}` : ''}`}
        subtitle="Voici où vous en êtes, et ce qu'il reste à faire."
        actions={<Select aria-label="Période" value={pk} onChange={(e) => setPk(e.target.value as PeriodKey)} className="w-44">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}
      />

      {isEmpty ? (
        <Card><EmptyState icon={<FileUp className="h-6 w-6" />} title="Commençons par vos données" text="Importez un relevé bancaire (CSV) et quelques factures : je retrouve les justificatifs, vérifie les paiements et vous dis ce qu'il reste à faire."
          action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => nav('/app/transactions')}>Importer un relevé</Button><Button variant="secondary" onClick={() => nav('/app/documents')}>Importer des factures</Button></div>} /></Card>
      ) : (
        <>
          <Card className="mb-6 border-accent/25 bg-accent-soft/60 p-5">
            <div className="flex gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
              <div><h2 className="text-sm font-semibold">Résumé</h2><p className="mt-1 text-[15px] leading-relaxed" data-testid="summary">{summary}</p>
                <p className="mt-2 text-xs text-muted">Calculé à partir de vos données importées. Les montants peuvent évoluer à mesure que vous complétez vos imports.</p></div>
            </div>
          </Card>

          <section aria-label="Indicateurs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map((t) => <KpiTile key={t.key} t={t} />)}
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Recettes et dépenses" subtitle="6 derniers mois" />
              <div className="h-64 px-2 pb-4 pt-2">
                {hasChartData ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.monthly} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={4}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                      <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickFormatter={eurShort} />
                      <Tooltip cursor={{ fill: 'var(--accent-soft)' }} formatter={(v) => formatMoney(Number(v))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg)' }} />
                      <Bar dataKey="income" name="Recettes" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="expenses" name="Dépenses" fill="var(--chart-4)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <p className="p-6 text-sm text-muted">Pas encore assez de données pour tracer le graphique.</p>}
              </div>
              <div className="flex gap-4 px-5 pb-4 text-xs text-muted"><Legend color="var(--chart-1)" label="Recettes" /><Legend color="var(--chart-4)" label="Dépenses" /></div>
            </Card>

            <Card>
              <CardHeader title="Dépenses par catégorie" subtitle={period.label} />
              {d.byCategory.length ? (
                <div className="px-5 pb-5 pt-2">
                  <div className="h-40"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={d.byCategory} dataKey="cents" nameKey="label" innerRadius={42} outerRadius={68} paddingAngle={2} stroke="none">{d.byCategory.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip formatter={(v) => formatMoney(Number(v))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg)' }} /></PieChart></ResponsiveContainer></div>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {d.byCategory.slice(0, 5).map((c, i) => <li key={c.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} /><span className="flex-1 truncate">{c.label}</span><Money cents={c.cents} className="text-muted" /></li>)}
                  </ul>
                </div>
              ) : <p className="p-5 text-sm text-muted">Aucune dépense sur cette période.</p>}
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Actions prioritaires" subtitle="Ce qui compte le plus, dans l'ordre" />
              <ActionList d={d} />
            </Card>
            <Card>
              <CardHeader title="Trésorerie" subtitle="Solde en fin de mois (comptes bancaires)" />
              <div className="h-48 px-2 pb-4 pt-2">
                {treasury.length >= 3 ? (
                  <ResponsiveContainer width="100%" height="100%"><AreaChart data={treasury} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs><linearGradient id="tre" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.25} /><stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                    <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickFormatter={eurShort} />
                    <Tooltip formatter={(v) => formatMoney(Number(v))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg)' }} />
                    <Area type="monotone" dataKey="balance" name="Solde" stroke="var(--chart-2)" strokeWidth={2} fill="url(#tre)" />
                  </AreaChart></ResponsiveContainer>
                ) : <p className="p-4 text-sm text-muted">{d.bankBalanceCents.value === null ? 'Renseignez le solde d\'ouverture de votre compte (Paramètres) pour voir l\'évolution.' : 'Il faut au moins 3 mois de données pour tracer la courbe.'}</p>}
              </div>
            </Card>
          </div>

          <section id="anomalies" className="mt-6 scroll-mt-20">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">Points à vérifier</h2>
            <AnomalyList d={d} />
          </section>
        </>
      )}
    </div>
  )
}

const Legend = ({ color, label }: { color: string; label: string }) => <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{label}</span>

function KpiTile({ t }: { t: Tile }) {
  const inner = (
    <Card className={cn('h-full p-5 transition-shadow', t.to && 'hover:shadow-md')}>
      <p className="text-sm text-muted">{t.label}</p>
      <p className={cn('mt-2 text-2xl font-semibold tracking-tight', t.tone === 'danger' && 'text-danger', t.tone === 'warning' && 'text-warning', t.tone === 'success' && 'text-success')}>{t.value}</p>
      {t.sub && <p className="mt-1 text-xs text-muted">{t.sub}</p>}
      {t.caveat && <p className="mt-2 flex items-start gap-1 text-xs text-warning"><Info className="mt-px h-3 w-3 shrink-0" aria-hidden />{t.caveat}</p>}
    </Card>
  )
  return t.to ? <Link to={t.to} className="block rounded-xl">{inner}</Link> : inner
}

function ActionList({ d }: { d: Dashboard }) {
  if (!d.topActions.length) return <div className="flex items-center gap-2 p-5 text-sm text-success"><CheckCircle2 className="h-4 w-4" />Rien d'urgent : tout est à jour.</div>
  return (
    <ul className="divide-y divide-border px-2 pb-2 pt-1">
      {d.topActions.map((a) => (
        <li key={a.id}>
          <Link to={a.to} className="group flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-surface-2">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', a.severity === 'high' ? 'bg-danger' : a.severity === 'medium' ? 'bg-warning' : 'bg-accent')} aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{a.label}</span><span className="block text-xs text-muted">{a.detail}</span></span>
            <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function AnomalyList({ d }: { d: Dashboard }) {
  const { store, data } = useApp()
  const nav = useNavigate()
  const dismissed = Object.keys(data.dismissedAnomalies).length
  if (!d.anomalies.length) return <Card className="p-5 text-sm text-muted">Aucune anomalie détectée pour le moment.{dismissed > 0 && <button className="ml-2 text-accent hover:underline" onClick={() => store.restoreAnomalies()}>Afficher les {dismissed} point(s) ignoré(s)</button>}</Card>
  const tone = { high: 'danger', medium: 'warning', low: 'neutral', info: 'info' } as const
  const label = { high: 'Important', medium: 'À vérifier', low: 'À regarder', info: 'Information' } as const
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {d.anomalies.slice(0, 8).map((a) => (
        <Card key={a.id} className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2"><AlertTriangle className={cn('mt-0.5 h-4 w-4 shrink-0', a.severity === 'high' ? 'text-danger' : a.severity === 'medium' ? 'text-warning' : 'text-muted')} aria-hidden /><h3 className="text-sm font-semibold">{a.title}</h3></div>
            <Badge tone={tone[a.severity]}>{label[a.severity]}</Badge>
          </div>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div><dt className="inline font-medium">Ce qui a été détecté : </dt><dd className="inline text-muted">{a.what}</dd></div>
            <div><dt className="inline font-medium">Pourquoi vérifier : </dt><dd className="inline text-muted">{a.why}</dd></div>
            <div><dt className="inline font-medium">Que faire : </dt><dd className="inline text-muted">{a.action}</dd></div>
          </dl>
          <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" onClick={() => nav(a.link)}>Voir</Button><Button size="sm" variant="ghost" onClick={() => store.dismissAnomaly(a.id)}><X className="h-3.5 w-3.5" />Ignorer</Button></div>
        </Card>
      ))}
    </div>
  )
}
