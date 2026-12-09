import { useMemo } from 'react'
import { Link2 } from 'lucide-react'
import type { Invoice, Transaction } from '../domain/types.ts'
import { useApp } from '../store/store.tsx'
import { invoiceState, outstandingCents } from '../domain/derive.ts'
import { nameSimilarity } from '../domain/text.ts'
import { Button, Dialog, EmptyState } from './ui.tsx'
import { Money } from './format.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

/** Associer manuellement une transaction à une facture existante (la plus proche en haut de liste). */
export function LinkInvoiceDialog({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, store, state } = useApp()
  const list = useMemo(() => {
    const dir = tx.amountCents > 0 ? 'sale' : 'purchase'
    return data.invoices
      .filter((i) => !i.cancelled && i.direction === dir)
      .map((i) => ({ i, out: outstandingCents(i, data.matches), score: nameSimilarity(tx.label, i.partyName) + (Math.abs((i.totalTtcCents ?? 0) - Math.abs(tx.amountCents)) < 1 ? 1 : 0) }))
      .filter((x) => (x.out ?? 0) > 0)
      .sort((a, b) => b.score - a.score).slice(0, 30)
  }, [data.invoices, data.matches, tx])
  return (
    <Dialog open onClose={onClose} title="Associer à une facture">
      <p className="mb-3 text-sm text-muted">{tx.label} · <Money cents={tx.amountCents} currency={tx.currency} /> · {fmtDate(tx.date)}</p>
      {list.length === 0 ? <EmptyState icon={<Link2 className="h-5 w-5" />} title="Aucune facture disponible" text="Importez d'abord la facture correspondante dans Documents." /> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {list.map(({ i, out }) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.partyName}</span><span className="block text-xs text-muted">{i.number ?? 'sans numéro'} · {fmtDate(i.issueDate)} · reste <Money cents={out} currency={i.currency} /></span></span>
              <Button size="sm" onClick={() => { const part = Math.min(Math.abs(tx.amountCents), out ?? 0); store.link(tx.id, i.id, part * (tx.amountCents > 0 ? 1 : -1) * (i.direction === 'sale' ? 1 : -1)); toast('Transaction associée'); onClose() }}>Associer</Button>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only">{state.today}</p>
    </Dialog>
  )
}

/** Associer manuellement une facture à une transaction non rapprochée. */
export function LinkTransactionDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const { data, store } = useApp()
  const st = invoiceState(inv, data, '9999-12-31')
  const list = useMemo(() => {
    const taken = new Set(data.matches.filter((m) => m.status === 'confirmed').map((m) => m.transactionId))
    return data.transactions
      .filter((t) => !taken.has(t.id) && (inv.direction === 'sale' ? t.amountCents > 0 && (t.type === 'sale' || t.type === 'other') : t.amountCents < 0 && t.type === 'expense'))
      .map((t) => ({ t, score: nameSimilarity(t.label, inv.partyName) + (Math.abs(t.amountCents) === Math.abs(inv.totalTtcCents ?? -1) ? 1 : 0) }))
      .sort((a, b) => b.score - a.score).slice(0, 30)
  }, [data.transactions, data.matches, inv])
  return (
    <Dialog open onClose={onClose} title="Associer un paiement">
      <p className="mb-3 text-sm text-muted">{inv.partyName} · {inv.number ?? 'sans numéro'} · reste <Money cents={st.outstandingCents} currency={inv.currency} /></p>
      {list.length === 0 ? <EmptyState icon={<Link2 className="h-5 w-5" />} title="Aucune transaction disponible" text="Importez un relevé qui couvre la période de cette facture." /> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {list.map(({ t }) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{t.label}</span><span className="block text-xs text-muted">{fmtDate(t.date)} · <Money cents={t.amountCents} currency={t.currency} /></span></span>
              <Button size="sm" onClick={() => { const part = Math.min(Math.abs(t.amountCents), st.outstandingCents ?? Math.abs(t.amountCents)); store.link(t.id, inv.id, part); toast('Paiement associé'); onClose() }}>Associer</Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
