import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, Clock, Copy, FileSearch, GitMerge, Link2, Mail, Paperclip, ShieldCheck, Undo2, X } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { invoiceHasPayment, invoiceState, reconStatus } from '../domain/derive.ts'
import type { Invoice, Match, Transaction } from '../domain/types.ts'
import { categoryLabel } from '../domain/categories.ts'
import { cleanLabel } from '../domain/text.ts'
import { Badge, Button, Card, Dialog, EmptyState, Notice, Tabs, Textarea } from '../components/ui.tsx'
import { Money, PageHeader, SOURCE_LABEL } from '../components/format.tsx'
import { LinkInvoiceDialog, LinkTransactionDialog } from '../components/LinkDialogs.tsx'
import { fmtDate } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'

type Tab = 'valider' | 'manquants' | 'sans-paiement' | 'confirmes'

export default function Reconciliation() {
  const { data, state, store } = useApp()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'valider'
  const setTab = (t: Tab) => setParams({ tab: t })
  const txById = useMemo(() => new Map(data.transactions.map((t) => [t.id, t])), [data.transactions])
  const invById = useMemo(() => new Map(data.invoices.map((i) => [i.id, i])), [data.invoices])

  const pendingByTx = useMemo(() => {
    const g = new Map<string, Match[]>()
    for (const m of data.matches) if (m.status === 'proposed' || m.status === 'ambiguous') g.set(m.transactionId, [...(g.get(m.transactionId) ?? []), m])
    return [...g.entries()].filter(([id]) => txById.has(id)).sort((a, b) => (txById.get(b[0])!.date).localeCompare(txById.get(a[0])!.date))
  }, [data.matches, txById])
  const missing = useMemo(() => data.transactions.filter((t) => reconStatus(t, data.matches, state.today) === 'missing_receipt').sort((a, b) => b.date.localeCompare(a.date)), [data.transactions, data.matches, state.today])
  const unpaid = useMemo(() => data.invoices.filter((i) => !i.cancelled && i.direction === 'purchase' && !invoiceHasPayment(i, data.matches) && invoiceState(i, data, state.today).status !== 'to_check'), [data, state.today])
  const confirmed = useMemo(() => data.matches.filter((m) => m.status === 'confirmed' && txById.has(m.transactionId)).sort((a, b) => txById.get(b.transactionId)!.date.localeCompare(txById.get(a.transactionId)!.date)), [data.matches, txById])
  const noData = data.transactions.length === 0 && data.invoices.length === 0

  return (
    <div className="fade-up">
      <PageHeader title="Rapprochements" subtitle="Je compare vos factures et vos paiements. Les cas sûrs sont confirmés ; les autres vous sont proposés — rien d'incertain n'est validé à votre place."
        actions={<Button variant="secondary" onClick={() => { store.rematch(); toast('Rapprochement recalculé') }}><GitMerge className="h-4 w-4" />Recalculer</Button>} />
      {noData ? (
        <Card><EmptyState icon={<GitMerge className="h-6 w-6" />} title="Rien à rapprocher pour l'instant" text="Importez vos factures (Documents) et un relevé bancaire (Transactions) : les correspondances apparaîtront ici." /></Card>
      ) : (
        <>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[
            { id: 'valider', label: 'À valider', count: pendingByTx.length }, { id: 'manquants', label: 'Justificatifs manquants', count: missing.length },
            { id: 'sans-paiement', label: 'Factures sans paiement', count: unpaid.length }, { id: 'confirmes', label: 'Confirmés', count: confirmed.length }]} />
          <div className="mt-4 space-y-3">
            {tab === 'valider' && (pendingByTx.length === 0
              ? <Card><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Tout est à jour" text="Aucune correspondance en attente de votre validation." /></Card>
              : pendingByTx.map(([txId, ms]) => <PendingCard key={txId} tx={txById.get(txId)!} matches={ms} invById={invById} />))}
            {tab === 'manquants' && <MissingTab txs={missing} />}
            {tab === 'sans-paiement' && (unpaid.length === 0
              ? <Card><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Aucune facture sans paiement" text="Toutes vos factures d'achat ont un paiement identifié, ou manquent de données pour en juger." /></Card>
              : <UnpaidTab invs={unpaid} />)}
            {tab === 'confirmes' && (confirmed.length === 0
              ? <Card><EmptyState icon={<Check className="h-6 w-6" />} title="Aucun rapprochement confirmé" text="Validez les propositions de l'onglet « À valider »." /></Card>
              : <Card className="divide-y divide-border">{confirmed.map((m) => {
                const t = txById.get(m.transactionId)!
                return (
                  <div key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{t.label}</p><p className="text-xs text-muted">{fmtDate(t.date)} · <Money cents={t.amountCents} currency={t.currency} /> → {m.allocations.map((a) => invById.get(a.invoiceId)?.number ?? invById.get(a.invoiceId)?.partyName ?? '?').join(' + ')}</p></div>
                    <Badge tone={m.origin === 'user' ? 'success' : 'info'}>{m.origin === 'user' ? 'Validé par vous' : 'Confirmé automatiquement'}</Badge>
                    <Button size="sm" variant="ghost" onClick={() => { store.unlink(m.id); toast('Rapprochement annulé') }}><Undo2 className="h-3.5 w-3.5" />Annuler</Button>
                  </div>
                )
              })}</Card>)}
          </div>
        </>
      )}
    </div>
  )
}

function PendingCard({ tx, matches, invById }: { tx: Transaction; matches: Match[]; invById: Map<string, Invoice> }) {
  const { store } = useApp()
  const ambiguous = matches.some((m) => m.status === 'ambiguous')
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="font-medium">{tx.label}</p><p className="text-sm text-muted">{fmtDate(tx.date)} · {SOURCE_LABEL[tx.source]} · <Money cents={tx.amountCents} currency={tx.currency} sign /></p></div>
        {ambiguous ? <Badge tone="warning">Plusieurs correspondances possibles</Badge> : <Badge tone="info">Correspondance proposée</Badge>}
      </div>
      {ambiguous && <p className="mt-2 text-sm text-muted">Ce paiement correspond à plusieurs factures de même montant. Choisissez la bonne : je ne peux pas deviner à votre place.</p>}
      <div className="mt-3 space-y-2">
        {matches.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-2 p-3 text-sm">
            <div className="min-w-0 flex-1">
              {m.allocations.map((a) => { const i = invById.get(a.invoiceId); return <p key={a.invoiceId} className="font-medium">{i?.partyName ?? '?'} <span className="font-normal text-muted">· {i?.number ?? 'sans numéro'} · {fmtDate(i?.issueDate)} · alloué <Money cents={Math.abs(a.amountCents)} /></span></p> })}
              <ul className="mt-1 text-xs text-muted">{m.reasons.map((r) => <li key={r}>• {r}</li>)}</ul>
            </div>
            <Badge tone={m.score >= 80 ? 'success' : 'warning'}>Score {m.score}/100</Badge>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => { store.confirm(m.id); toast('Rapprochement confirmé') }}><Check className="h-3.5 w-3.5" />{ambiguous ? 'C\'est celle-ci' : 'Confirmer'}</Button>
              {!ambiguous && <Button size="sm" variant="secondary" onClick={() => store.reject(m.id)}><X className="h-3.5 w-3.5" />Refuser</Button>}
            </div>
          </div>
        ))}
        {ambiguous && <Button size="sm" variant="ghost" onClick={() => matches.forEach((m) => store.reject(m.id))}>Aucune de ces factures</Button>}
      </div>
    </Card>
  )
}

function MissingTab({ txs }: { txs: Transaction[] }) {
  const { store } = useApp()
  const nav = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [linkTx, setLinkTx] = useState<Transaction | null>(null)
  const [mail, setMail] = useState<Transaction | null>(null)
  if (!txs.length) return <Card><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Aucun justificatif manquant" text="Chaque dépense est rapprochée d'une facture, ou marquée comme n'en nécessitant pas." /></Card>
  const reason = (t: Transaction) => t.category === 'meals' || t.category === 'travel' ? `Aucune facture de ${Math.abs(t.amountCents) / 100} € trouvée — un ticket suffit souvent pour ce type de dépense.` : `Aucune facture de ${(Math.abs(t.amountCents) / 100).toFixed(2).replace('.', ',')} € trouvée autour du ${fmtDate(t.date)}.`
  const action = (t: Transaction) => t.category === 'meals' || t.category === 'travel' ? 'Photographiez le ticket ou retrouvez-le dans vos mails.' : `Téléchargez la facture depuis l'espace client de ${cleanLabel(t.label)}, ou demandez-la.`
  return (
    <>
      <input ref={fileRef} type="file" hidden accept="application/pdf,image/*" multiple aria-label="Ajouter un justificatif" onChange={async (e) => { if (e.target.files?.length) { const r = await store.ingestFiles([...e.target.files]); if (r.added) { toast('Justificatif ajouté : validez-le pour lancer le rapprochement'); nav('/app/documents') } } }} />
      <Notice tone="info">Les opérations qui n'ont pas besoin d'une facture commerciale (impôts, cotisations, frais bancaires, versements) ne sont pas listées ici.</Notice>
      {txs.map((t) => (
        <Card key={t.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs uppercase tracking-wide text-muted">Fournisseur présumé</p><p className="font-medium">{cleanLabel(t.label)}</p></div>
            <div className="text-right"><Money cents={t.amountCents} currency={t.currency} className="text-lg font-semibold" /><p className="text-xs text-muted">{fmtDate(t.date)} · {SOURCE_LABEL[t.source]} · {categoryLabel(t.category)}</p></div>
          </div>
          <p className="mt-3 text-sm"><span className="font-medium">Pourquoi : </span><span className="text-muted">{reason(t)}</span></p>
          <p className="text-sm"><span className="font-medium">À faire : </span><span className="text-muted">{action(t)}</span></p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => fileRef.current?.click()}><Paperclip className="h-3.5 w-3.5" />Ajouter le justificatif</Button>
            <Button size="sm" variant="secondary" onClick={() => setLinkTx(t)}><Link2 className="h-3.5 w-3.5" />Associer un document existant</Button>
            <Button size="sm" variant="secondary" onClick={() => setMail(t)}><Mail className="h-3.5 w-3.5" />Demander la facture</Button>
            <Button size="sm" variant="ghost" onClick={() => { store.patchTx(t.id, { receiptNotNeeded: true }); toast('Marquée : aucun justificatif nécessaire') }}>Pas de justificatif nécessaire</Button>
            <Button size="sm" variant="ghost" onClick={() => { store.snooze(t.id, 7); toast('Reportée de 7 jours') }}><Clock className="h-3.5 w-3.5" />Reporter</Button>
          </div>
        </Card>
      ))}
      {linkTx && <LinkInvoiceDialog tx={linkTx} onClose={() => setLinkTx(null)} />}
      {mail && <SupplierMail tx={mail} onClose={() => setMail(null)} />}
    </>
  )
}

function SupplierMail({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data } = useApp()
  const name = cleanLabel(tx.label)
  const me = data.company
  const [body, setBody] = useState(`Bonjour,\n\nJe ne retrouve pas la facture correspondant à mon paiement de ${(Math.abs(tx.amountCents) / 100).toFixed(2).replace('.', ',')} € du ${fmtDate(tx.date)} (« ${tx.label} »).\n\nPourriez-vous me l'envoyer au format PDF à l'adresse de facturation de mon compte ?\n\nMerci d'avance,\n${me ? `${me.firstName} ${me.lastName}` : ''}${me?.companyName ? `\n${me.companyName}` : ''}`)
  return (
    <Dialog open onClose={onClose} title={`Demande de facture — ${name}`}>
      <Notice tone="info">Brouillon à copier : rien n'est envoyé automatiquement.</Notice>
      <Textarea className="mt-3 min-h-52" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" />
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Fermer</Button><Button onClick={() => { void navigator.clipboard?.writeText(body); toast('Message copié') }}><Copy className="h-4 w-4" />Copier</Button></div>
    </Dialog>
  )
}

function UnpaidTab({ invs }: { invs: Invoice[] }) {
  const [inv, setInv] = useState<Invoice | null>(null)
  return (
    <>
      <Notice tone="info">Ces factures fournisseurs n'ont aucun paiement identifié. Elles sont peut-être réglées autrement (autre compte, carte personnelle) ou pas encore payées.</Notice>
      <Card className="divide-y divide-border">
        {invs.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <FileSearch className="h-4 w-4 text-muted" aria-hidden />
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.partyName}</p><p className="text-xs text-muted">{i.number ?? 'sans numéro'} · {fmtDate(i.issueDate)}</p></div>
            <Money cents={i.totalTtcCents} currency={i.currency} className="font-medium" />
            <Button size="sm" variant="secondary" onClick={() => setInv(i)}><Link2 className="h-3.5 w-3.5" />Associer un paiement</Button>
          </div>
        ))}
      </Card>
      {inv && <LinkTransactionDialog inv={inv} onClose={() => setInv(null)} />}
    </>
  )
}
