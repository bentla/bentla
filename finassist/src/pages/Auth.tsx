import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, Database, MonitorPlay } from 'lucide-react'
import { supabase, hasBackend } from '../lib/supabase.ts'
import { useApp } from '../store/store.tsx'
import { Button, Card, Field, Input, Notice } from '../components/ui.tsx'
import { Logo } from '../components/Logo.tsx'

export default function Auth({ initialMode }: { initialMode: 'signin' | 'signup' }) {
  const { state, store } = useApp()
  const nav = useNavigate()
  const [mode, setMode] = useState(initialMode)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null)
  const [f, setF] = useState({ firstName: '', lastName: '', company: '', email: '', password: '' })
  if (state.ready && state.mode) return <Navigate to="/app" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true); setMsg(null)
    try {
      if (mode === 'signup') {
        if (f.password.length < 10) { setMsg({ tone: 'danger', text: 'Le mot de passe doit contenir au moins 10 caractères.' }); return }
        const { data, error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { first_name: f.firstName, last_name: f.lastName, company_name: f.company }, emailRedirectTo: window.location.origin + '/connexion' } })
        if (error) throw error
        if (!data.session) setMsg({ tone: 'success', text: 'Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
        if (error) throw error
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      setMsg({ tone: 'danger', text: /invalid login/i.test(m) ? 'E-mail ou mot de passe incorrect.' : /already registered/i.test(m) ? 'Un compte existe déjà avec cet e-mail.' : /network|fetch/i.test(m) ? 'Connexion impossible. Vérifiez votre réseau.' : 'Une erreur est survenue. Réessayez.' })
    } finally { setBusy(false) }
  }
  async function reset() {
    if (!supabase || !f.email) { setMsg({ tone: 'danger', text: 'Saisissez d\'abord votre e-mail.' }); return }
    await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: window.location.origin + '/connexion' })
    setMsg({ tone: 'success', text: 'Si un compte existe, un e-mail de réinitialisation vient d\'être envoyé.' })
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <Link to="/" className="mb-6 flex items-center gap-2 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" />Retour au site</Link>
      <Logo className="mb-6" />
      <Card className="w-full max-w-md p-6">
        <h1 className="text-xl font-semibold tracking-tight">{mode === 'signup' ? 'Créer votre espace' : 'Se connecter'}</h1>
        <p className="mt-1 text-sm text-muted">{mode === 'signup' ? 'Gratuit pendant la bêta. Aucune carte bancaire.' : 'Retrouvez vos factures et vos paiements.'}</p>

        {hasBackend ? (
          <form onSubmit={submit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Prénom"><Input required autoComplete="given-name" value={f.firstName} onChange={set('firstName')} /></Field>
                  <Field label="Nom"><Input required autoComplete="family-name" value={f.lastName} onChange={set('lastName')} /></Field>
                </div>
                <Field label="Nom de l'entreprise"><Input required autoComplete="organization" value={f.company} onChange={set('company')} /></Field>
              </>
            )}
            <Field label="E-mail"><Input type="email" required autoComplete="email" value={f.email} onChange={set('email')} /></Field>
            <Field label="Mot de passe" hint={mode === 'signup' ? '10 caractères minimum, avec majuscule, minuscule et chiffre.' : undefined}>
              <Input type="password" required minLength={mode === 'signup' ? 10 : 1} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} />
            </Field>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            <Button type="submit" className="w-full" size="lg" loading={busy}>{mode === 'signup' ? 'Créer mon espace' : 'Me connecter'}</Button>
            <div className="flex items-center justify-between text-sm">
              <button type="button" className="text-accent hover:underline" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMsg(null) }}>{mode === 'signup' ? 'J\'ai déjà un compte' : 'Créer un compte'}</button>
              {mode === 'signin' && <button type="button" className="text-muted hover:underline" onClick={reset}>Mot de passe oublié ?</button>}
            </div>
          </form>
        ) : (
          <div className="mt-5">
            <Notice tone="warning" title="Les comptes en ligne ne sont pas configurés">
              Cette installation n'est pas reliée à un projet Supabase (variables <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code>). Vous pouvez tout de même essayer l'application :
            </Notice>
          </div>
        )}

        <div className="mt-6 space-y-2 border-t border-border pt-5">
          <Button variant="secondary" className="w-full" onClick={() => { store.startDemo(); nav('/app') }}><MonitorPlay className="h-4 w-4" />Tester la démonstration (données fictives)</Button>
          {!hasBackend && <Button variant="secondary" className="w-full" onClick={() => { store.startLocal(); nav('/app') }}><Database className="h-4 w-4" />Utiliser en mode local (données dans ce navigateur)</Button>}
        </div>
      </Card>
    </div>
  )
}
