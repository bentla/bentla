import { useMemo, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import type { TxSource } from '../domain/types.ts'
import { detectMapping, detectSource, FIELD_LABELS, normalizeRows, type ColumnMapping, type FieldKey, type Table } from '../domain/importTransactions.ts'
import { useApp } from '../store/store.tsx'
import { Button, Dialog, Field, Notice, Select } from './ui.tsx'
import { Money, SOURCE_LABEL, TYPE_LABEL } from './format.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

const FIELDS: FieldKey[] = ['date', 'label', 'amount', 'debit', 'credit', 'gross', 'fee', 'net', 'currency', 'type', 'externalRef', 'status', 'category']

export function ImportWizard({ table, filename, onClose }: { table: Table; filename: string; onClose: () => void }) {
  const { store } = useApp()
  const [source, setSource] = useState<TxSource>(() => detectSource(table.headers))
  const [mapping, setMapping] = useState<ColumnMapping>(() => detectMapping(table.headers))
  const res = useMemo(() => normalizeRows(table, { source, mapping }), [table, source, mapping])
  const ok = res.transactions.length > 0
  const setField = (k: FieldKey, v: string) => setMapping((m) => { const n = { ...m }; if (v) n[k] = v; else delete n[k]; return n })

  return (
    <Dialog open onClose={onClose} title={`Importer « ${filename} »`} xl>
      <div className="space-y-5">
        <Notice tone="info">J'ai reconnu les colonnes automatiquement. Vérifiez l'aperçu avant d'importer ; les lignes déjà importées seront ignorées.</Notice>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Origine du fichier"><Select value={source} onChange={(e) => setSource(e.target.value as TxSource)}>{(['bank', 'stripe', 'paypal', 'other'] as TxSource[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}{s === 'bank' ? ' (relevé)' : ' (export CSV)'}</option>)}</Select></Field>
        </div>
        <details className="rounded-lg border border-border p-3" open={!mapping.date || (!mapping.amount && !mapping.debit && !mapping.credit && !mapping.gross)}>
          <summary className="cursor-pointer text-sm font-medium">Correspondance des colonnes</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {FIELDS.map((k) => (
              <Field key={k} label={FIELD_LABELS[k]}>
                <Select value={mapping[k] ?? ''} onChange={(e) => setField(k, e.target.value)}><option value="">— non utilisée —</option>{table.headers.map((h) => <option key={h} value={h}>{h}</option>)}</Select>
              </Field>
            ))}
          </div>
        </details>
        {res.warnings.map((w) => <Notice key={w} tone="warning">{w}</Notice>)}
        <div>
          <p className="mb-2 text-sm"><strong>{res.transactions.length}</strong> ligne{res.transactions.length > 1 ? 's' : ''} reconnue{res.transactions.length > 1 ? 's' : ''}{res.skipped.length > 0 && <> • <span className="text-warning">{res.skipped.length} ignorée{res.skipped.length > 1 ? 's' : ''}</span></>}</p>
          <div className="max-h-64 overflow-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface-2 text-left text-xs text-muted"><tr><th className="px-3 py-2">Date</th><th>Libellé</th><th>Type</th><th className="text-right">Montant</th><th className="pr-3 text-right">Frais</th></tr></thead>
              <tbody className="divide-y divide-border">{res.transactions.slice(0, 8).map((t) => (
                <tr key={t.id}><td className="whitespace-nowrap px-3 py-2">{fmtDate(t.date)}</td><td className="max-w-[16rem] truncate">{t.label}</td><td>{TYPE_LABEL[t.type]}</td><td className="text-right"><Money cents={t.amountCents} currency={t.currency} /></td><td className="pr-3 text-right text-muted">{t.feeCents ? <Money cents={t.feeCents} /> : '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {res.skipped.length > 0 && <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer"><AlertTriangle className="mr-1 inline h-3 w-3" />Voir les lignes ignorées</summary><ul className="mt-1">{res.skipped.slice(0, 10).map((s) => <li key={s.row}>Ligne {s.row} : {s.reason}</li>)}</ul></details>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button disabled={!ok} onClick={() => {
            const b = store.importTransactions({ table, mapping, source, filename })
            toast(`${b.insertedCount} transaction${b.insertedCount > 1 ? 's' : ''} ajoutée${b.insertedCount > 1 ? 's' : ''}${b.duplicateCount ? `, ${b.duplicateCount} doublon${b.duplicateCount > 1 ? 's' : ''} ignoré${b.duplicateCount > 1 ? 's' : ''}` : ''}`)
            onClose()
          }}><Check className="h-4 w-4" />Importer {res.transactions.length} ligne{res.transactions.length > 1 ? 's' : ''}</Button>
        </div>
      </div>
    </Dialog>
  )
}
