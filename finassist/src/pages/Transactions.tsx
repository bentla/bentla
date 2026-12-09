import { useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, FileDown, Search, Trash2, UploadCloud } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import type { Transaction, TxSource, TxType } from '../domain/types.ts'
import { reconStatus, RECON_LABEL, type ReconStatus } from '../domain/derive.ts'
import { readTableFromFile, parseCsvText, type Table } from '../domain/importTransactions.ts'
import { CATEGORIES, categoryLabel } from '../domain/categories.ts'
import { Badge, Button, Card, ConfirmButton, Dialog, EmptyState, Field, Input, Notice, Select } from '../components/ui.tsx'
import { Money, PageHeader, ReconBadge, SOURCE_LABEL, TYPE_LABEL } from '../components/format.tsx'
import { ImportWizard } from '../components/ImportWizard.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'
import { addDays } from '../domain/dates.ts'

const SAMPLE_BANK = (today: string) => {
  const d = (n: number) => { const x = addDays(today, -n); return `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}` }
  return `Date;Libellé;Débit;Crédit\n${d(20)};PRLV NOTION LABS;9,60;\n${d(18)};CB AMAZON EU SARL;142,80;\n${d(15)};VIR SEPA CLIENT EXEMPLE F-2026-001;;1 200,00\n${d(12)};VIR STRIPE PAYOUT;;980,00\n${d(10)};CB RESTAURANT LE PORT;48,50;\n${d(8)};VIREMENT INTERNE EPARGNE;500,00;\n${d(5)};PRLV URSSAF;640,00;\n`
}

export default function Transactions() {
  const { data, state } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [imp, setImp] = useState<{ table: Table; filename: string } | null>(null)
  const [q, setQ] = useState('')
  const [type, setType] = useState<TxType | ''>('')
  const [src, setSrc] = useState<TxSource | ''>('')
  const [status, setStatus] = useState<ReconStatus | ''>('')
  const [limit, setLimit] = useState(50)
  const [sel, setSel] = useState<Transaction | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onFile(f: File | null | undefined) {
    if (!f) return
    setError(null)
    if (f.size > 10 * 1024 * 1024) { setError('Fichier trop volumineux (10 Mo maximum).'); return }
    try {
      const table = await readTableFromFile(f)
      if (!table.headers.length || !table.rows.length) { setError('Ce fichier semble vide ou illisible. Exportez-le au format CSV ou XLSX.'); return }
      setImp({ table, filename: f.name })
    } catch { setError('Impossible de lire ce fichier. Vérifiez qu\'il s\'agit bien d\'un CSV ou d\'un XLSX.') }
    finally { if (fileRef.current) fileRef.current.value = '' }
  }

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.transactions
      .map((t) => ({ t, s: reconStatus(t, data.matches, state.today) }))
      .filter(({ t, s }) => (!needle || t.label.toLowerCase().includes(needle) || (t.externalRef ?? '').toLowerCase().includes(needle)) && (!type || t.type === type) && (!src || t.source === src) && (!status || s === status))
      .sort((a, b) => b.t.date.localeCompare(a.t.date))
  }, [data.transactions, data.matches, q, type, src, status, state.today])

  return (
    <div className="fade-up">
      <PageHeader title="Transactions" subtitle="Importez vos relevés bancaires et vos exports Stripe ou PayPal. Les versements de plateformes ne sont jamais comptés comme de nouvelles ventes."
        actions={<><Button variant="secondary" onClick={() => setImp({ table: parseCsvText(SAMPLE_BANK(state.today)), filename: 'releve_exemple.csv' })}><FileDown className="h-4 w-4" />Essayer avec un exemple</Button><Button onClick={() => fileRef.current?.click()}><UploadCloud className="h-4 w-4" />Importer un fichier</Button></>} />
      <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.xls,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="Importer un fichier de transactions" />
      {error && <div className="mb-4"><Notice tone="danger">{error}</Notice></div>}

      {data.batches.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs text-muted">
          {data.batches.slice(0, 4).map((b) => <Badge key={b.id}>{b.filename} · {SOURCE_LABEL[b.source]} · {b.insertedCount} ajoutées{b.duplicateCount ? ` · ${b.duplicateCount} doublons` : ''}</Badge>)}
        </div>
      )}

      {data.transactions.length === 0 ? (
        <Card><EmptyState icon={<ArrowLeftRight className="h-6 w-6" />} title="Aucune transaction" text="Exportez un relevé CSV depuis votre banque (ou un export Stripe / PayPal), puis déposez-le ici. Je reconnais les colonnes tout seul." action={<Button onClick={() => fileRef.current?.click()}>Importer un fichier</Button>} /></Card>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative sm:col-span-2 lg:col-span-1"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden /><Input aria-label="Rechercher" className="pl-9" placeholder="Rechercher un libellé…" value={q} onChange={(e) => { setQ(e.target.value); setLimit(50) }} /></div>
            <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value as TxType | '')}><option value="">Tous les types</option>{(Object.keys(TYPE_LABEL) as TxType[]).map((k) => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}</Select>
            <Select aria-label="Source" value={src} onChange={(e) => setSrc(e.target.value as TxSource | '')}><option value="">Toutes les sources</option>{(Object.keys(SOURCE_LABEL) as TxSource[]).map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}</Select>
            <Select aria-label="Statut" value={status} onChange={(e) => setStatus(e.target.value as ReconStatus | '')}><option value="">Tous les statuts</option>{(Object.keys(RECON_LABEL) as ReconStatus[]).map((k) => <option key={k} value={k}>{RECON_LABEL[k]}</option>)}</Select>
          </div>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-surface-2 text-left text-xs text-muted"><tr><th className="px-5 py-3 font-medium">Date</th><th className="font-medium">Libellé</th><th className="font-medium">Source</th><th className="font-medium">Type</th><th className="text-right font-medium">Montant</th><th className="px-5 font-medium">Statut</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {rows.slice(0, limit).map(({ t, s }) => (
                    <tr key={t.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setSel(t)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setSel(t) }}>
                      <td className="whitespace-nowrap px-5 py-3">{fmtDate(t.date)}</td>
                      <td className="max-w-[20rem] truncate"><span className="font-medium">{t.label}</span>{t.category && t.type === 'expense' && <span className="ml-2 text-xs text-muted">{categoryLabel(t.category)}</span>}</td>
                      <td><Badge>{SOURCE_LABEL[t.source]}</Badge></td>
                      <td className="text-muted">{TYPE_LABEL[t.type]}</td>
                      <td className="text-right font-medium">
                        <Money cents={t.amountCents} currency={t.currency} className={t.amountCents > 0 ? 'text-success' : ''} sign />{t.feeCents > 0 && <span className="block text-xs font-normal text-muted">frais <Money cents={t.feeCents} /></span>}
                      </td>
                      <td className="px-5"><ReconBadge status={s} /></td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-muted">Aucune transaction ne correspond à ces filtres.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted"><span>{rows.length} transaction{rows.length > 1 ? 's' : ''}</span>{rows.length > limit && <Button size="sm" variant="secondary" onClick={() => setLimit(limit + 100)}>Afficher plus</Button>}</div>
          </Card>
        </>
      )}

      {imp && <ImportWizard table={imp.table} filename={imp.filename} onClose={() => setImp(null)} />}
      {sel && <TxDialog tx={data.transactions.find((t) => t.id === sel.id) ?? sel} onClose={() => setSel(null)} />}
    </div>
  )
}

function TxDialog({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { store, data, state } = useApp()
  const s = reconStatus(tx, data.matches, state.today)
  const m = data.matches.filter((x) => x.transactionId === tx.id && x.status !== 'rejected')
  return (
    <Dialog open onClose={onClose} title="Détail de la transaction">
      <div className="space-y-4 text-sm">
        <div className="rounded-lg bg-surface-2 p-4"><p className="font-medium">{tx.label}</p><p className="mt-1 text-muted">{fmtDate(tx.date)} · {SOURCE_LABEL[tx.source]}{tx.externalRef ? ` · ${tx.externalRef}` : ''}</p>
          <p className="mt-2 text-xl font-semibold"><Money cents={tx.amountCents} currency={tx.currency} sign /></p>{tx.feeCents > 0 && <p className="text-xs text-muted">Frais <Money cents={tx.feeCents} /> · net <Money cents={tx.netCents} /></p>}</div>
        <div className="flex items-center gap-2"><ReconBadge status={s} />{m.map((x) => <Badge key={x.id} tone="info">score {x.score}</Badge>)}</div>
        {tx.flags.includes('type_inconnu') && <Notice tone="warning">Type de transaction non reconnu : vérifiez la classification ci-dessous.</Notice>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select value={tx.type} onChange={(e) => store.patchTx(tx.id, { type: e.target.value as TxType, flags: tx.flags.filter((f) => f !== 'type_inconnu') })}>{(Object.keys(TYPE_LABEL) as TxType[]).map((k) => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}</Select></Field>
          <Field label="Catégorie"><Select value={tx.category ?? 'uncategorized'} onChange={(e) => store.patchTx(tx.id, { category: e.target.value })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
        </div>
        <p className="text-xs text-muted">Corriger le type met à jour vos recettes, vos dépenses et les justificatifs attendus. Un rapprochement existant reste inchangé.</p>
        <div className="flex justify-between border-t border-border pt-4">
          <ConfirmButton label="Supprimer" confirmLabel="Confirmer" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onConfirm={() => { store.deleteTx(tx.id); toast('Transaction supprimée'); onClose() }} />
          <Button onClick={() => { store.rematch(); onClose() }}>Fermer et recalculer</Button>
        </div>
      </div>
    </Dialog>
  )
}
