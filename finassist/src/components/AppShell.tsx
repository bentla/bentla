import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ArrowLeftRight, BellRing, FileBarChart, FileText, GitMerge, Landmark, LayoutDashboard, LogOut, Menu, Moon, Receipt, RotateCcw, Settings, Sparkles, Sun, X, Check, CloudOff } from 'lucide-react'
import { useApp } from '../store/store.tsx'
import { navFor } from '../lib/nav.ts'
import { cn } from '../lib/utils.ts'
import { Button, Spinner } from './ui.tsx'
import { reconStatus } from '../domain/derive.ts'
import { Logo } from './Logo.tsx'

const ICONS = { LayoutDashboard, Sparkles, FileText, ArrowLeftRight, GitMerge, Receipt, BellRing, Landmark, FileBarChart, Settings } as const

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = () => {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    try { localStorage.setItem('clairo.theme', next ? 'dark' : 'light') } catch { /* stockage indisponible */ }
    setDark(next)
  }
  return { dark, toggle }
}

export function AppShell() {
  const { state, data, store } = useApp()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const { dark, toggle } = useTheme()
  const items = useMemo(() => navFor(data.company), [data.company])
  useEffect(() => { setOpen(false) }, [nav])

  const counts = useMemo(() => {
    const pending = data.transactions.filter((t) => ['proposed', 'ambiguous', 'missing_receipt'].includes(reconStatus(t, data.matches, state.today))).length
    return { documents: data.documents.filter((d) => d.status === 'needs_review' || d.status === 'error').length, reconciliation: pending } as Record<string, number>
  }, [data, state.today])

  const sidebar = (
    <nav aria-label="Navigation principale" className="flex h-full flex-col">
      <div className="px-5 py-5"><Logo /></div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {items.map((it) => {
          const Icon = ICONS[it.icon as keyof typeof ICONS]
          const badge = it.key === 'documents' ? counts.documents : it.key === 'reconciliation' ? counts.reconciliation : 0
          return (
            <li key={it.key}>
              <NavLink to={it.to} end={it.to === '/app'} className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors', isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg')}>
                <Icon className="h-[18px] w-[18px]" aria-hidden />
                <span className="flex-1">{it.label}</span>
                {badge > 0 && <span className="rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning" aria-label={`${badge} à traiter`}>{badge}</span>}
              </NavLink>
            </li>
          )
        })}
      </ul>
      <div className="border-t border-border p-3 text-xs text-muted">
        <p className="truncate px-2 pb-2 font-medium text-fg">{data.company?.companyName || 'Mon entreprise'}</p>
        <button onClick={() => { void store.signOut().then(() => nav('/')) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-muted hover:bg-surface-2 hover:text-fg">
          <LogOut className="h-4 w-4" aria-hidden />{state.mode === 'live' ? 'Se déconnecter' : 'Quitter'}
        </button>
      </div>
    </nav>
  )

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-surface lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <aside className="fade-up absolute inset-y-0 left-0 w-72 bg-surface shadow-xl">
            <button onClick={() => setOpen(false)} aria-label="Fermer le menu" className="absolute right-3 top-4 rounded-md p-1 text-muted"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-surface/90 px-4 backdrop-blur lg:px-8">
        <button onClick={() => setOpen(true)} aria-label="Ouvrir le menu" className="rounded-md p-1.5 text-muted hover:bg-surface-2 lg:hidden"><Menu className="h-5 w-5" /></button>
        <div className="lg:hidden"><Logo compact /></div>
        <div className="flex-1" />
        {state.mode === 'live' && (
          <span className="flex items-center gap-1.5 text-xs text-muted" role="status">
            {state.sync === 'saving' ? <><Spinner className="h-3.5 w-3.5" />Enregistrement…</> : state.sync === 'error' ? <span className="flex items-center gap-1 text-danger"><CloudOff className="h-3.5 w-3.5" />Non enregistré</span> : <><Check className="h-3.5 w-3.5 text-success" />Enregistré</>}
          </span>
        )}
        <button onClick={toggle} aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'} className="rounded-md p-2 text-muted hover:bg-surface-2">{dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}</button>
      </div>
      {state.mode === 'demo' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-sm text-warning lg:px-8" role="status">
          <span><strong>Mode démonstration</strong> — toutes les données sont fictives. N'importez pas de vrais documents ici.</span>
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => store.resetDemo()}><RotateCcw className="h-3.5 w-3.5" />Réinitialiser</Button>
            <Button size="sm" variant="secondary" onClick={() => { store.leave(); nav('/') }}>Quitter la démo</Button>
          </span>
        </div>
      )}
      {state.mode === 'local' && (
        <div className="border-b border-accent/20 bg-accent-soft px-4 py-2 text-sm text-accent lg:px-8" role="status">
          <strong>Mode local</strong> — vos données restent uniquement dans ce navigateur (pas de sauvegarde en ligne, pas d'analyse IA des photos).
        </div>
      )}
      {state.syncError && state.mode === 'live' && <div role="alert" className="border-b border-danger/30 bg-danger-soft px-4 py-2 text-sm text-danger lg:px-8">{state.syncError}</div>}
      <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-8"><Outlet /></main>
    </div>
  )
}
