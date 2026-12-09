import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, CheckCircle2, FileText, Image as ImageIcon, Loader2, Sparkles, Trash2, UploadCloud, AlertTriangle } from 'lucide-react'
import { useApp, blankExtraction } from '../store/store.tsx'
import type { DocKind, DocumentRecord, Extraction } from '../domain/types.ts'
import { checkExtraction } from '../domain/extraction.ts'
import { CATEGORIES } from '../domain/categories.ts'
import { Badge, Button, Card, ConfirmButton, Dialog, EmptyState, Field, Input, Notice, Select, Tabs } from '../components/ui.tsx'
import { DocStatusBadge, Money, PageHeader } from '../components/format.tsx'
import { AmountInput } from '../components/AmountInput.tsx'
import { fmtDate, cn } from '../lib/utils.ts'
import { toast } from '../lib/toast.ts'
import { MAX_FILE_BYTES } from '../lib/files.ts'

type Filter = 'all' | 'review' | 'validated' | 'progress' | 'error'
const KINDS: [DocKind, string][] = [['purchase_invoice', 'Facture d\'achat'], ['receipt', 'Ticket / reçu'], ['sales_invoice', 'Facture de vente'], ['credit_note', 'Avoir'], ['other', 'Autre document'], ['unknown', 'Non identifié']]

export default function Documents() {
  const { data, state, store } = useApp()
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)

  const docs = data.documents
  const counts = useMemo(() => ({
    all: docs.length, review: docs.filter((d) => d.status === 'needs_review' || d.status === 'analyzed').length, validated: docs.filter((d) => d.status === 'validated').length,
    progress: docs.filter((d) => d.status === 'pending' || d.status === 'analyzing').length, error: docs.filter((d) => d.status === 'error').length,
  }), [docs])
  const shown = docs.filter((d) => filter === 'all' || (filter === 'review' && (d.status === 'needs_review' || d.status === 'analyzed')) || (filter === 'validated' && d.status === 'validated') ||
    (filter === 'progress' && (d.status === 'pending' || d.status === 'analyzing')) || (filter === 'error' && d.status === 'error'))

  const upload = useCallback(async (files: FileList | File[] | null) => {
    if (!files || !files.length) return
    setBusy(true)
    try {
      const res = await store.ingestFiles([...files])
      if (res.added) toast(`${res.added} document${res.added > 1 ? 's' : ''} ajouté${res.added > 1 ? 's' : ''} — analyse en cours`)
      for (const r of res.rejected) toast(`${r.name} : ${r.reason}`, 'error')
    } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; if (camRef.current) camRef.current.value = '' }
  }, [store])

  const open = docs.find((d) => d.id === openId) ?? null

  return (
    <div className="fade-up">
      <PageHeader title="Documents" subtitle="Importez vos factures et justificatifs : je lis les informations, vous vérifiez, puis je les rapproche de vos paiements."
        actions={state.mode === 'demo' ? <Button variant="secondary" onClick={() => store.addSampleDocument()}><Sparkles className="h-4 w-4" />Ajouter une facture d'exemple</Button> : undefined} />

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files) }}
        className={cn('rounded-xl border-2 border-dashed p-8 text-center transition-colors', drag ? 'border-accent bg-accent-soft' : 'border-border bg-surface')}
      >
        <UploadCloud className="mx-auto h-9 w-9 text-accent" aria-hidden />
        <p className="mt-3 font-medium">Glissez vos factures ici</p>
        <p className="mt-1 text-sm text-muted">PDF, JPG, PNG ou WEBP — {MAX_FILE_BYTES / 1024 / 1024} Mo maximum par fichier. Import multiple possible.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button onClick={() => fileRef.current?.click()} loading={busy}><FileText className="h-4 w-4" />Choisir des fichiers</Button>
          <Button variant="secondary" onClick={() => camRef.current?.click()}><Camera className="h-4 w-4" />Photographier</Button>
        </div>
        <input ref={fileRef} type="file" hidden multiple accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => void upload(e.target.files)} aria-label="Choisir des fichiers à importer" />
        <input ref={camRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => void upload(e.target.files)} aria-label="Prendre une photo" />
        {state.mode === 'local' && <p className="mt-4 text-xs text-muted">Mode local : les PDF avec texte sont lus dans votre navigateur ; les photos sont à saisir à la main. L'analyse IA complète est disponible avec un compte.</p>}
        {state.mode === 'live' && <p className="mt-4 text-xs text-muted">Vos fichiers sont stockés dans un espace privé. Seul le document analysé est transmis au service d'IA, sans vos autres données.</p>}
      </div>

      <div className="mt-6"><Tabs<Filter> value={filter} onChange={setFilter} tabs={[{ id: 'all', label: 'Tous', count: counts.all }, { id: 'review', label: 'À vérifier', count: counts.review }, { id: 'validated', label: 'Validés', count: counts.validated }, { id: 'progress', label: 'En cours', count: counts.progress }, { id: 'error', label: 'Erreurs', count: counts.error }]} /></div>

      <Card className="mt-4 overflow-hidden">
        {shown.length === 0 ? (
          <EmptyState icon={<FileText className="h-6 w-6" />} title={docs.length ? 'Aucun document dans ce filtre' : 'Aucun document pour le moment'} text={docs.length ? 'Changez de filtre pour voir les autres documents.' : 'Déposez une facture ou un ticket : je m\'occupe de la lecture.'} />
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((d) => <DocRow key={d.id} d={d} onOpen={() => setOpenId(d.id)} />)}
          </ul>
        )}
      </Card>

      {open && <ReviewDialog doc={open} onClose={() => setOpenId(null)} />}
    </div>
  )
}

function DocRow({ d, onOpen }: { d: DocumentRecord; onOpen: () => void }) {
  const e = d.extraction
  const working = d.status === 'pending' || d.status === 'analyzing'
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-surface-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">{d.mimeType.startsWith('image') ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{d.name}</span>
          <span className="block truncate text-xs text-muted">{working ? 'Analyse en cours…' : d.status === 'error' ? d.errorMessage : [e?.supplierName ?? e?.customerName, e?.invoiceNumber, fmtDate(e?.issueDate)].filter((x) => x && x !== '—').join(' · ') || 'Informations à compléter'}</span>
        </span>
        <span className="hidden text-right sm:block">{e?.totalTtcCents != null && <Money cents={e.totalTtcCents} className="text-sm font-medium" />}</span>
        {working ? <Badge tone="info"><Loader2 className="h-3 w-3 animate-spin" />{d.status === 'pending' ? 'En attente' : 'En cours d\'analyse'}</Badge> : <DocStatusBadge status={d.status} />}
      </button>
    </li>
  )
}

function MockInvoice({ e }: { e: Extraction }) {
  return (
    <div className="mx-auto max-w-sm rounded-md border border-border bg-white p-5 text-[11px] text-slate-700 shadow-sm">
      <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">Document fictif — démonstration</p>
      <p className="mt-3 text-base font-semibold text-slate-900">{e.supplierName ?? e.customerName ?? '—'}</p>
      <p className="mt-1">Facture {e.invoiceNumber ?? '—'}</p><p>Émise le {fmtDate(e.issueDate)}</p>
      <div className="mt-4 space-y-1 border-t border-slate-200 pt-3">
        <div className="flex justify-between"><span>Total HT</span><Money cents={e.totalHtCents} /></div>
        <div className="flex justify-between"><span>TVA</span><Money cents={e.vatCents} /></div>
        <div className="flex justify-between text-sm font-semibold text-slate-900"><span>Total TTC</span><Money cents={e.totalTtcCents} /></div>
      </div>
    </div>
  )
}

function Preview({ doc }: { doc: DocumentRecord }) {
  const { store } = useApp()
  const [url, setUrl] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading')
  useEffect(() => {
    let alive = true; let obj: string | null = null
    setState('loading')
    store.documentUrl(doc).then((u) => { if (!alive) return; if (u?.startsWith('blob:')) obj = u; setUrl(u); setState(u ? 'ready' : 'none') }).catch(() => alive && setState('none'))
    return () => { alive = false; if (obj) URL.revokeObjectURL(obj) }
  }, [doc.id, doc.storagePath, doc.demo, store]) // eslint-disable-line react-hooks/exhaustive-deps
  if (doc.demo && doc.extraction) return <MockInvoice e={doc.extraction} />
  if (state === 'loading') return <div className="flex h-72 items-center justify-center text-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>
  if (state === 'none' || !url) return <Notice tone="warning" title="Aperçu indisponible">Le fichier original n'a pas pu être chargé.</Notice>
  return doc.mimeType === 'application/pdf'
    ? <iframe title={`Aperçu de ${doc.name}`} src={url} className="h-[28rem] w-full rounded-lg border border-border bg-white" />
    : <img alt={`Aperçu de ${doc.name}`} src={url} className="mx-auto max-h-[28rem] rounded-lg border border-border object-contain" />
}

function ReviewDialog({ doc, onClose }: { doc: DocumentRecord; onClose: () => void }) {
  const { store } = useApp()
  const e = doc.extraction ?? blankExtraction(null)
  const check = useMemo(() => checkExtraction(e), [e])
  const [err, setErr] = useState<string | null>(null)
  const working = doc.status === 'pending' || doc.status === 'analyzing'
  const p = (patch: Partial<Extraction>) => store.editExtraction(doc.id, patch)
  const missing = (v: unknown) => v === null || v === ''
  const warn = (v: unknown) => (missing(v) ? 'border-warning ring-1 ring-warning/40' : '')

  return (
    <Dialog open onClose={onClose} title={doc.name} xl>
      <div className="grid gap-6 md:grid-cols-2">
        <div><h3 className="mb-2 text-sm font-semibold">Document original</h3><Preview doc={doc} />{e.notes && <p className="mt-3 text-xs text-muted">{e.notes}</p>}</div>
        <div className="space-y-4">
          <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Informations extraites</h3><div className="flex items-center gap-2">{doc.extraction && <Badge tone={e.confidence >= 0.8 ? 'success' : e.confidence >= 0.6 ? 'warning' : 'danger'}>Confiance {Math.round(e.confidence * 100)} %</Badge>}<DocStatusBadge status={doc.status} /></div></div>
          {working && <Notice tone="info"><span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Analyse en cours…</span></Notice>}
          {doc.status === 'error' && <Notice tone="danger" title="Erreur de traitement">{doc.errorMessage} Vous pouvez saisir les informations vous-même.</Notice>}
          {doc.status !== 'validated' && check.issues.length > 0 && doc.extraction && (
            <Notice tone="warning" title="À vérifier avant de valider"><ul className="list-inside list-disc">{check.issues.map((i) => <li key={i}>{i}</li>)}</ul></Notice>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type de document" className="col-span-2"><Select value={e.documentType} onChange={(ev) => p({ documentType: ev.target.value as DocKind })} className={e.documentType === 'unknown' ? 'border-warning' : ''}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Fournisseur"><Input value={e.supplierName ?? ''} onChange={(ev) => p({ supplierName: ev.target.value || null })} className={warn(e.supplierName ?? e.customerName)} /></Field>
            <Field label="Client"><Input value={e.customerName ?? ''} onChange={(ev) => p({ customerName: ev.target.value || null })} /></Field>
            <Field label="N° de facture"><Input value={e.invoiceNumber ?? ''} onChange={(ev) => p({ invoiceNumber: ev.target.value || null })} /></Field>
            <Field label="Devise"><Input value={e.currency ?? ''} maxLength={3} onChange={(ev) => p({ currency: ev.target.value.toUpperCase() || null })} /></Field>
            <Field label="Date d'émission"><Input type="date" value={e.issueDate ?? ''} onChange={(ev) => p({ issueDate: ev.target.value || null })} className={warn(e.issueDate)} /></Field>
            <Field label="Date d'échéance"><Input type="date" value={e.dueDate ?? ''} onChange={(ev) => p({ dueDate: ev.target.value || null })} /></Field>
            <Field label="Montant HT (€)"><AmountInput cents={e.totalHtCents} onChange={(c) => p({ totalHtCents: c })} aria-label="Montant HT" /></Field>
            <Field label="TVA (€)"><AmountInput cents={e.vatCents} onChange={(c) => p({ vatCents: c })} aria-label="Montant de TVA" /></Field>
            <Field label="Montant TTC (€)"><AmountInput cents={e.totalTtcCents} onChange={(c) => p({ totalTtcCents: c })} invalid={e.totalTtcCents === null} aria-label="Montant TTC" /></Field>
            <Field label="Taux de TVA (%)"><Input inputMode="decimal" value={e.vatRate ?? ''} placeholder={e.vatBreakdown.length ? 'Plusieurs taux' : ''} onChange={(ev) => p({ vatRate: ev.target.value === '' ? null : Number(ev.target.value.replace(',', '.')) || 0 })} /></Field>
            <Field label="Catégorie" className="col-span-2"><Select value={e.suggestedCategory ?? 'uncategorized'} onChange={(ev) => p({ suggestedCategory: ev.target.value })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
            <Field label="N° de TVA intracommunautaire"><Input value={e.vatNumber ?? ''} onChange={(ev) => p({ vatNumber: ev.target.value || null })} /></Field>
            <Field label="Référence de paiement"><Input value={e.paymentReference ?? ''} onChange={(ev) => p({ paymentReference: ev.target.value || null })} /></Field>
          </div>
          {e.vatBreakdown.length > 0 && (
            <div className="rounded-lg border border-border p-3 text-sm"><p className="mb-1 font-medium">Détail par taux de TVA</p>
              <table className="w-full text-xs"><thead className="text-left text-muted"><tr><th className="py-1">Taux</th><th>Base HT</th><th>TVA</th></tr></thead><tbody>{e.vatBreakdown.map((l, i) => <tr key={i}><td className="py-1">{l.rate ?? '—'} %</td><td><Money cents={l.baseCents} /></td><td><Money cents={l.vatCents} /></td></tr>)}</tbody></table></div>
          )}
          {doc.corrections.length > 0 && <details className="text-xs text-muted"><summary className="cursor-pointer">{doc.corrections.length} correction(s) manuelle(s) enregistrée(s)</summary><ul className="mt-1 space-y-0.5">{doc.corrections.slice(-8).map((c, i) => <li key={i}>{c.field} : {String(c.from ?? '∅')} → {String(c.to ?? '∅')}</li>)}</ul></details>}
          {err && <Notice tone="danger">{err}</Notice>}
          <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
            <ConfirmButton label="Supprimer" confirmLabel="Confirmer la suppression" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onConfirm={() => { store.deleteDocument(doc.id); toast('Document supprimé'); onClose() }} />
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose}>Fermer</Button>
              <Button disabled={working} onClick={() => { const r = store.validateDocument(doc.id); if (!r.ok) setErr(r.reason ?? 'Validation impossible.'); else { toast('Document validé — rapprochement relancé'); onClose() } }}>
                {doc.status === 'validated' ? <><CheckCircle2 className="h-4 w-4" />Enregistrer les corrections</> : <><CheckCircle2 className="h-4 w-4" />Valider</>}
              </Button>
            </div>
          </div>
          {doc.status === 'validated' && <p className="flex items-center gap-1 text-xs text-muted"><AlertTriangle className="h-3 w-3" />Modifier un document validé le repasse « À vérifier » jusqu'à nouvelle validation.</p>}
        </div>
      </div>
    </Dialog>
  )
}
