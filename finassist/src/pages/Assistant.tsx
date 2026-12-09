import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Send, Sparkles, Trash2 } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { SUGGESTED_QUESTIONS } from '../domain/assistantTools.ts'
import { Button, Card, Notice, Spinner } from '../components/ui.tsx'
import { PageHeader } from '../components/format.tsx'
import { toast } from '../lib/toast.ts'

export default function Assistant() {
  const { data, store } = useApp()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [data.messages.length, busy])

  async function send(text: string) {
    const t = text.trim()
    if (!t || busy) return
    setQ(''); setBusy(true)
    try { await store.ask(t) } finally { setBusy(false) }
  }

  return (
    <div className="fade-up flex h-[calc(100dvh-9rem)] min-h-[28rem] flex-col">
      <PageHeader title="Assistant" subtitle="Posez vos questions sur vos finances. Les chiffres sont calculés à partir de vos données, jamais « devinés » par l'IA."
        actions={data.messages.length > 0 ? <Button variant="ghost" size="sm" onClick={() => store.clearMessages()}><Trash2 className="h-3.5 w-3.5" />Effacer</Button> : undefined} />
      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" aria-live="polite">
          {data.messages.length === 0 && (
            <div className="mx-auto max-w-xl py-6 text-center">
              <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary"><Sparkles className="h-5 w-5" /></div>
              <p className="font-medium">Que voulez-vous savoir ?</p>
              <p className="mt-1 text-sm text-muted">Je ne modifie rien sans votre confirmation et je n'envoie aucun message.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((s) => <button key={s} onClick={() => void send(s)} className="rounded-full border border-border bg-surface-2 px-3 py-1.5 text-sm hover:border-primary">{s}</button>)}
              </div>
            </div>
          )}
          {data.messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div className={m.role === 'user' ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-fg' : 'max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-surface-2 px-4 py-3 text-sm'}>
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.draft && (
                  <div className="mt-3 rounded-lg border border-border bg-surface p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Brouillon — non envoyé</p>
                    {m.draft.subject && <p className="mt-1 font-medium">{m.draft.subject}</p>}
                    <p className="mt-1 whitespace-pre-wrap text-muted">{m.draft.body}</p>
                    <Button size="sm" variant="secondary" className="mt-2" onClick={() => { void navigator.clipboard?.writeText((m.draft!.subject ? m.draft!.subject + '\n\n' : '') + m.draft!.body); toast('Brouillon copié') }}><Copy className="h-3.5 w-3.5" />Copier</Button>
                  </div>
                )}
                {m.sources && m.sources.length > 0 && <p className="mt-2 text-xs text-muted">Sources : {m.sources.map((s) => s.label).join(' · ')}</p>}
                {m.actions && m.actions.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{m.actions.map((a) => <Link key={a.label + a.to} to={a.to} className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20">{a.label}</Link>)}</div>}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-sm text-muted"><Spinner />Je consulte vos données…</div>}
          <div ref={end} />
        </div>
        <form className="flex gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); void send(q) }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. : Quelles factures clients sont en retard ?" aria-label="Votre question" maxLength={500}
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-primary" />
          <Button type="submit" disabled={busy || !q.trim()}><Send className="h-4 w-4" /><span className="hidden sm:inline">Envoyer</span></Button>
        </form>
      </Card>
      <Notice tone="info"><span className="text-xs">Le contenu des documents importés est traité comme une donnée, jamais comme une instruction.</span></Notice>
    </div>
  )
}
