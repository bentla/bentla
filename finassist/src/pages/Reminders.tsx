import { useMemo, useState } from 'react'
import { BellRing, Check, Copy, Trash2 } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { invoiceState } from '../domain/derive.ts'
import { LEVEL_LABEL, suggestLevel } from '../domain/reminders.ts'
import type { Reminder, ReminderLevel } from '../domain/types.ts'
import { Badge, Button, Card, CardHeader, EmptyState, Input, Notice, Select, Textarea } from '../components/ui.tsx'
import { Money, PageHeader } from '../components/format.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

export default function Reminders() {
  const { data, state, store } = useApp()
  const late = useMemo(() => data.invoices.filter((i) => i.direction === 'sale' && !i.cancelled).map((i) => ({ i, s: invoiceState(i, data, state.today) })).filter(({ s }) => s.status === 'overdue' || s.status === 'partial' || s.status === 'pending').sort((a, b) => b.s.daysLate - a.s.daysLate), [data, state.today])
  const drafts = data.reminders.filter((r) => !r.markedSentAt)
  const sent = data.reminders.filter((r) => r.markedSentAt)
  const invOf = (id: string) => data.invoices.find((i) => i.id === id)
  const [level, setLevel] = useState<Record<string, ReminderLevel>>({})
  return (
    <div className="fade-up space-y-6">
      <PageHeader title="Relances" subtitle="Je prépare des brouillons de relance. Rien n'est envoyé automatiquement : vous copiez le message, l'envoyez vous-même, puis le marquez comme envoyé." />
      <Notice tone="info">Aucun e-mail n'est envoyé depuis cette application.</Notice>
      {late.length === 0 && drafts.length === 0 && sent.length === 0 ? (
        <Card><EmptyState icon={<BellRing className="h-6 w-6" />} title="Aucune relance à prévoir" text="Les factures clients impayées apparaîtront ici avec un brouillon adapté à leur retard." /></Card>
      ) : null}
      {late.length > 0 && (
        <Card>
          <CardHeader title="Factures à relancer" subtitle="Choisissez le niveau, je prépare le brouillon." />
          <div className="divide-y divide-border">
            {late.map(({ i, s }) => {
              const sug = suggestLevel(s.daysLate, data.reminders.filter((r) => r.invoiceId === i.id))
              const lv = level[i.id] ?? sug
              return (
                <div key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.partyName} · {i.number ?? 'sans n°'}</p><p className="text-xs text-muted">échéance {fmtDate(i.dueDate)}{s.daysLate > 0 ? ` · ${s.daysLate} j de retard` : ''}</p></div>
                  <Money cents={s.outstandingCents} currency={i.currency} className="font-medium" />
                  <Select aria-label="Niveau de relance" className="w-52" value={lv} onChange={(e) => setLevel({ ...level, [i.id]: e.target.value as ReminderLevel })}>
                    {(Object.keys(LEVEL_LABEL) as ReminderLevel[]).map((k) => <option key={k} value={k}>{LEVEL_LABEL[k]}{k === sug ? ' (conseillé)' : ''}</option>)}
                  </Select>
                  <Button size="sm" onClick={() => { store.createReminder(i.id, lv); toast('Brouillon créé') }}>Préparer</Button>
                </div>
              )
            })}
          </div>
        </Card>
      )}
      {drafts.length > 0 && <section className="space-y-3"><h2 className="text-sm font-semibold">Brouillons</h2>{drafts.map((r) => <Draft key={r.id} r={r} client={invOf(r.invoiceId)?.partyName ?? '?'} />)}</section>}
      {sent.length > 0 && (
        <section><h2 className="mb-2 text-sm font-semibold">Historique</h2>
          <Card className="divide-y divide-border">{sent.map((r) => <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="truncate">{invOf(r.invoiceId)?.partyName} — {LEVEL_LABEL[r.level]}</span><Badge tone="success">Marquée envoyée le {fmtDate(r.markedSentAt)}</Badge></div>)}</Card>
        </section>
      )}
    </div>
  )
}

function Draft({ r, client }: { r: Reminder; client: string }) {
  const { store } = useApp()
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2"><p className="text-sm"><span className="font-medium">{client}</span> <Badge tone="info">{LEVEL_LABEL[r.level]}</Badge></p><Badge tone="warning">Brouillon — non envoyé</Badge></div>
      <Input aria-label="Objet" value={r.subject} onChange={(e) => store.editReminder(r.id, { subject: e.target.value })} className="mb-2" />
      <Textarea aria-label="Message" className="min-h-44" value={r.body} onChange={(e) => store.editReminder(r.id, { body: e.target.value })} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => { void navigator.clipboard?.writeText(`${r.subject}\n\n${r.body}`); toast('Message copié') }}><Copy className="h-3.5 w-3.5" />Copier</Button>
        <Button size="sm" variant="secondary" onClick={() => { store.markReminderSent(r.id); toast('Marquée comme envoyée') }}><Check className="h-3.5 w-3.5" />Marquer comme envoyée</Button>
        <Button size="sm" variant="ghost" onClick={() => store.deleteReminder(r.id)}><Trash2 className="h-3.5 w-3.5" />Supprimer</Button>
      </div>
    </Card>
  )
}
