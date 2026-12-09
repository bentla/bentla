import { useMemo, useState } from 'react'
import { Download, FileArchive, FileSpreadsheet, FileText } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { resolvePeriod, type PeriodKey } from '../domain/dates.ts'
import { buildCsvFiles, buildPackSummary, buildAccountantZip, buildSummaryPdf } from '../domain/export.ts'
import { Button, Card, CardHeader, Notice, Select } from '../components/ui.tsx'
import { Money, PageHeader } from '../components/format.tsx'
import { download } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

const PERIODS: [PeriodKey, string][] = [['this_month', 'Ce mois-ci'], ['last_month', 'Mois dernier'], ['quarter', 'Ce trimestre'], ['year', 'Cette année'], ['all', 'Toute la période']]

export default function Reports() {
  const { data, state, store } = useApp()
  const [pk, setPk] = useState<PeriodKey>('year')
  const [busy, setBusy] = useState<string | null>(null)
  const period = useMemo(() => resolvePeriod(pk, state.today), [pk, state.today])
  const sum = useMemo(() => buildPackSummary(data, period, state.today), [data, period, state.today])
  const slug = `clairo_${pk}_${state.today}`
  async function run(kind: 'zip' | 'csv' | 'pdf') {
    setBusy(kind)
    try {
      if (kind === 'zip') {
        const z = await buildAccountantZip(data, period, state.today, { getFile: (d) => store.documentBlob(d) })
        download(`${slug}.zip`, z, 'application/zip')
      } else if (kind === 'pdf') download(`${slug}.pdf`, new Blob([buildSummaryPdf(data, period, state.today)], { type: 'application/pdf' }))
      else for (const [n, c] of Object.entries(buildCsvFiles(data, period, state.today))) download(n, c, 'text/csv;charset=utf-8')
      toast('Export prêt')
    } catch { toast('Export impossible : réessayez.') } finally { setBusy(null) }
  }
  const empty = data.transactions.length === 0 && data.invoices.length === 0
  return (
    <div className="fade-up space-y-6">
      <PageHeader title="Rapports" subtitle="Préparez le dossier pour votre comptable : justificatifs, CSV et synthèse. Ce n'est pas un fichier FEC réglementaire." actions={<Select aria-label="Période" className="w-48" value={pk} onChange={(e) => setPk(e.target.value as PeriodKey)}>{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>} />
      <Card>
        <CardHeader title={`Synthèse — ${period.label}`} />
        <div className="grid gap-4 p-5 sm:grid-cols-4 text-sm">
          <div><p className="text-muted">Recettes</p><Money cents={sum.revenueCents} className="text-lg font-semibold" /></div>
          <div><p className="text-muted">Dépenses</p><Money cents={sum.expensesCents} className="text-lg font-semibold" /></div>
          <div><p className="text-muted">Transactions</p><p className="text-lg font-semibold">{sum.counts.transactions}</p></div>
          <div><p className="text-muted">Éléments non résolus</p><p className="text-lg font-semibold">{sum.counts.unresolved}</p></div>
        </div>
        {sum.unresolved.length > 0 && <div className="px-5 pb-5"><Notice tone="warning" title="Le dossier mentionnera ces éléments comme non résolus">{sum.unresolved.slice(0, 5).map((u) => <p key={u.label} className="text-sm">• {u.label}</p>)}{sum.unresolved.length > 5 && <p className="text-sm">… et {sum.unresolved.length - 5} autres</p>}</Notice></div>}
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        {([['zip', FileArchive, 'Dossier complet (ZIP)', 'CSV + PDF + justificatifs'], ['csv', FileSpreadsheet, 'Fichiers CSV', 'Transactions, factures, rapprochements'], ['pdf', FileText, 'Synthèse PDF', 'Résumé lisible']] as const).map(([k, Icon, t, s]) => (
          <Card key={k} className="flex flex-col p-5"><Icon className="h-6 w-6 text-primary" /><p className="mt-3 font-medium">{t}</p><p className="text-sm text-muted">{s}</p>
            <Button className="mt-4" disabled={empty} loading={busy === k} onClick={() => void run(k)}><Download className="h-4 w-4" />Télécharger</Button></Card>
        ))}
      </div>
      {empty && <p className="text-sm text-muted">Importez des données pour pouvoir exporter.</p>}
    </div>
  )
}
