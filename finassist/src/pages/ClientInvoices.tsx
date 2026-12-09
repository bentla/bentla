import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, FilePlus2, Link2, Mail, Receipt, Trash2 } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { invoiceState } from '../domain/derive.ts'
import type { Invoice } from '../domain/types.ts'
import type { InvoiceStatus } from '../domain/derive.ts'
import { uid } from '../domain/text.ts'
import { Button, Card, Dialog, EmptyState, Field, Input, Notice, Tabs } from '../components/ui.tsx'
import { InvoiceStatusBadge, Money, PageHeader } from '../components/format.tsx'
import { AmountInput } from '../components/AmountInput.tsx'
import { LinkTransactionDialog } from '../components/LinkDialogs.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

type F = 'all' | 'open' | 'late' | 'paid'

export default function ClientInvoices() {
  const { data, state } = useApp()
  const [f, setF] = useState<F>('all')
  const [open, setOpen] = useState<Invoice | null>(null)
  const [creating, setCreating] = useState(false)
  const rows = useMemo(() => data.invoices.filter((i) => i.direction === 'sale').map((i) => ({ i, s: invoiceState(i, data, state.today) })).sort((a, b) => (b.i.issueDate ?? '').localeCompare(a.i.issueDate ?? '')), [data, state.today])
  const shown = rows.filter(({ s }) => f === 'all' || (f === 'paid' ? s.status === 'paid' : f === 'late' ? s.status === 'overdue' : ['unpaid', 'partial', 'overdue', 'to_check'].includes(s.status as string)))
  const cnt = (p: (s: InvoiceStatus) => boolean) => rows.filter(({ s }) => p(s.status)).length
  return (
    <div className="fade-up">
      <PageHeader title="Factures clients" subtitle="Suivez ce qui vous est dû. Une facture n'est « en retard » que si vos relevés couvrent sa date d'échéance."
        actions={<Button onClick={() => setCreating(true)}><FilePlus2 className="h-4 w-4" />Nouvelle facture</Button>} />
      {rows.length === 0 ? (
        <Card><EmptyState icon={<Receipt className="h-6 w-6" />} title="Aucune facture client" text="Importez une facture émise (Documents) ou saisissez-la ici. Elle sera rapprochée de vos encaissements." action={<Button onClick={() => setCreating(true)}>Créer une facture</Button>} /></Card>
      ) : (
        <>
          <Tabs<F> value={f} onChange={setF} tabs={[{ id: 'all', label: 'Toutes', count: rows.length }, { id: 'open', label: 'À encaisser', count: cnt((s) => s !== 'paid' && s !== 'cancelled') }, { id: 'late', label: 'En retard', count: cnt((s) => s === 'overdue') }, { id: 'paid', label: 'Payées', count: cnt((s) => s === 'paid') }]} />
          <Card className="mt-4 divide-y divide-border">
            {shown.length === 0 && <p className="p-6 text-center text-sm text-muted">Aucune facture dans cette vue.</p>}
            {shown.map(({ i, s }) => (
              <button key={i.id} onClick={() => setOpen(i)} className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left text-sm hover:bg-surface-2">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.partyName}</span><span className="block text-xs text-muted">{i.number ?? 'sans numéro'} · émise {fmtDate(i.issueDate)} · échéance {fmtDate(i.dueDate)}</span></span>
                <span className="text-right"><Money cents={i.totalTtcCents} currency={i.currency} className="font-medium" />{s.paidCents > 0 && s.status !== 'paid' && <span className="block text-xs text-muted">reçu <Money cents={s.paidCents} currency={i.currency} /></span>}</span>
                <InvoiceStatusBadge status={s.status} />
              </button>
            ))}
          </Card>
        </>
      )}
      {open && <InvoiceDialog id={open.id} onClose={() => setOpen(null)} />}
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function InvoiceDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, state, store } = useApp()
  const nav = useNavigate()
  const [link, setLink] = useState(false)
  const inv = data.invoices.find((i) => i.id === id)
  if (!inv) return null
  const s = invoiceState(inv, data, state.today)
  const txById = new Map(data.transactions.map((t) => [t.id, t]))
  const pays = data.matches.filter((m) => m.status === 'confirmed' && m.allocations.some((a) => a.invoiceId === id))
  return (
    <Dialog open onClose={onClose} title={`${inv.partyName} — ${inv.number ?? 'sans numéro'}`}>
      <div className="flex flex-wrap items-center gap-2"><InvoiceStatusBadge status={s.status} />{s.reason && <span className="text-sm text-muted">{s.reason}</span>}</div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted">Total TTC</dt><dd className="font-medium"><Money cents={inv.totalTtcCents} currency={inv.currency} /></dd></div>
        <div><dt className="text-muted">Reste à encaisser</dt><dd className="font-medium"><Money cents={s.outstandingCents} currency={inv.currency} /></dd></div>
        <div><dt className="text-muted">Émission</dt><dd>{fmtDate(inv.issueDate)}</dd></div>
        <div><dt className="text-muted">Échéance</dt><dd>{fmtDate(inv.dueDate)}</dd></div>
      </dl>
      <h3 className="mt-5 text-sm font-semibold">Paiements reçus</h3>
      {pays.length === 0 ? <p className="mt-1 text-sm text-muted">Aucun paiement rapproché.</p> : (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-sm">
          {pays.map((m) => { const t = txById.get(m.transactionId); const a = m.allocations.find((x) => x.invoiceId === id)!
            return <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="truncate">{t?.label ?? '?'} · {fmtDate(t?.date)}</span><Money cents={a.amountCents} currency={inv.currency} /></li> })}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setLink(true)}><Link2 className="h-3.5 w-3.5" />Associer un paiement</Button>
        {s.status !== 'paid' && s.status !== 'cancelled' && <Button size="sm" onClick={() => { const r = store.createReminder(inv.id, s.daysLate > 0 ? (s.daysLate > 15 ? 'second' : 'first') : 'before'); if (r) { toast('Brouillon de relance créé'); nav('/app/relances') } }}><Mail className="h-3.5 w-3.5" />Préparer une relance</Button>}
        <Button size="sm" variant="ghost" onClick={() => { store.setInvoiceCancelled(inv.id, !inv.cancelled); onClose() }}><Ban className="h-3.5 w-3.5" />{inv.cancelled ? 'Rétablir' : 'Annuler la facture'}</Button>
        <Button size="sm" variant="ghost" onClick={() => { if (confirm('Supprimer cette facture ?')) { store.deleteInvoice(inv.id); onClose() } }}><Trash2 className="h-3.5 w-3.5" />Supprimer</Button>
      </div>
      {link && <LinkTransactionDialog inv={inv} onClose={() => setLink(false)} />}
    </Dialog>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { state, store } = useApp()
  const [name, setName] = useState(''); const [number, setNumber] = useState('')
  const [issue, setIssue] = useState(state.today); const [due, setDue] = useState('')
  const [ht, setHt] = useState<number | null>(null); const [vatPct, setVatPct] = useState('20')
  const rate = Number(vatPct.replace(',', '.')); const okRate = Number.isFinite(rate) && rate >= 0 && rate <= 100
  const vat = ht !== null && okRate ? Math.round(ht * rate / 100) : null
  const ttc = ht !== null && vat !== null ? ht + vat : null
  const valid = name.trim() && ttc !== null && ttc > 0 && issue
  return (
    <Dialog open onClose={onClose} title="Nouvelle facture client">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client" className="sm:col-span-2"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="N° de facture"><Input value={number} onChange={(e) => setNumber(e.target.value)} /></Field>
        <Field label="Émission"><Input type="date" value={issue} onChange={(e) => setIssue(e.target.value)} /></Field>
        <Field label="Échéance"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Montant HT (€)"><AmountInput cents={ht} onChange={setHt} /></Field>
        <Field label="Taux de TVA (%)" hint="0 si franchise en base"><Input inputMode="decimal" value={vatPct} onChange={(e) => setVatPct(e.target.value)} /></Field>
        <Field label="Total TTC"><div className="flex h-10 items-center text-sm font-medium"><Money cents={ttc} /></div></Field>
      </div>
      <Notice tone="info">Cette saisie enregistre la facture pour le suivi ; elle n'émet ni n'envoie aucun document.</Notice>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Annuler</Button>
        <Button disabled={!valid} onClick={() => {
          store.saveInvoice({ id: uid('inv'), direction: 'sale', number: number.trim() || null, partyName: name.trim(), vatNumber: null, issueDate: issue, dueDate: due || null, totalHtCents: ht, vatCents: vat, totalTtcCents: ttc, currency: 'EUR', vatBreakdown: ht !== null && vat !== null ? [{ rate: rate, baseCents: ht, vatCents: vat }] : [], category: null, documentId: null, cancelled: false, paymentReference: number.trim() || null, createdAt: new Date().toISOString() })
          toast('Facture enregistrée'); onClose()
        }}>Enregistrer</Button>
      </div>
    </Dialog>
  )
}
