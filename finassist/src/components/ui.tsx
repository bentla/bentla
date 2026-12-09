import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react'
import { cn } from '../lib/utils.ts'
import { onToast, type ToastItem } from '../lib/toast.ts'

// ─── Button ─────────────────────────────────────────────────────────────────────
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; loading?: boolean }
export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...p }: BtnProps) {
  return (
    <button
      {...p} disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 select-none whitespace-nowrap',
        size === 'sm' ? 'h-8 px-3 text-sm' : size === 'lg' ? 'h-12 px-6 text-base' : 'h-10 px-4 text-sm',
        variant === 'primary' && 'bg-primary text-primary-fg hover:opacity-90',
        variant === 'secondary' && 'border border-border bg-surface text-fg hover:bg-surface-2',
        variant === 'ghost' && 'text-muted hover:bg-accent-soft hover:text-fg',
        variant === 'danger' && 'bg-danger text-white hover:opacity-90',
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

// ─── Card ───────────────────────────────────────────────────────────────────────
export const Card = ({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={cn('rounded-xl border border-border bg-surface shadow-card', className)}>{children}</div>
)
export const CardHeader = ({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) => (
  <div className="flex items-start justify-between gap-3 px-5 pt-5">
    <div><h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>{subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}</div>
    {action}
  </div>
)

// ─── Badge ──────────────────────────────────────────────────────────────────────
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
export const Badge = ({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
    tone === 'neutral' && 'bg-surface-2 text-muted ring-1 ring-border', tone === 'success' && 'bg-success-soft text-success', tone === 'warning' && 'bg-warning-soft text-warning',
    tone === 'danger' && 'bg-danger-soft text-danger', tone === 'info' && 'bg-accent-soft text-accent', className)}>{children}</span>
)

// ─── Form ───────────────────────────────────────────────────────────────────────
const field = 'w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-60'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(field, 'h-10', className)} />
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cn(field, 'py-2', className)} />
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cn(field, 'h-10 pr-8', className)}>{children}</select>
export function Field({ label, hint, children, className, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn('block', className)}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

// ─── Dialog / Drawer ────────────────────────────────────────────────────────────
export function Dialog({ open, onClose, title, children, wide, xl, side }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; xl?: boolean; side?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus() }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex" role="presentation">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <div
        ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className={cn('fade-up relative z-10 flex max-h-full flex-col bg-surface shadow-xl outline-none', side ? 'ml-auto h-full w-full max-w-xl' : cn('m-auto w-[calc(100%-2rem)] rounded-2xl', xl ? 'max-w-5xl' : wide ? 'max-w-3xl' : 'max-w-lg'))}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer" className="rounded-md p-1 text-muted hover:bg-surface-2"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>, document.body)
}

// ─── Tabs ───────────────────────────────────────────────────────────────────────
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1 ring-1 ring-border">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors', value === t.id ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
          {t.label}{t.count !== undefined && t.count > 0 && <span className="rounded-full bg-accent-soft px-1.5 text-xs text-accent">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

// ─── Divers ─────────────────────────────────────────────────────────────────────
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton rounded-md', className)} aria-hidden />
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-label="Chargement" />

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Notice({ tone = 'info', title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' || tone === 'neutral' ? Info : AlertTriangle
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-4 text-sm',
      tone === 'success' && 'border-success/25 bg-success-soft', tone === 'warning' && 'border-warning/30 bg-warning-soft', tone === 'danger' && 'border-danger/30 bg-danger-soft', (tone === 'info' || tone === 'neutral') && 'border-accent/20 bg-accent-soft')}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone === 'success' && 'text-success', tone === 'warning' && 'text-warning', tone === 'danger' && 'text-danger', (tone === 'info' || tone === 'neutral') && 'text-accent')} aria-hidden />
      <div className="min-w-0 flex-1">{title && <p className="font-medium">{title}</p>}{children && <div className={cn(title && 'mt-0.5 text-muted')}>{children}</div>}</div>
      {action}
    </div>
  )
}

export function Progress({ value, tone = 'success' }: { value: number; tone?: 'success' | 'warning' | 'info' }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-all duration-500', tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : 'bg-accent')} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([])
  useEffect(() => onToast((t) => { setItems((x) => [...x, t]); setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 4500) }), [])
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={cn('fade-up pointer-events-auto flex max-w-md items-center gap-2 rounded-lg px-4 py-3 text-sm shadow-lg', t.kind === 'error' ? 'bg-danger text-white' : 'bg-primary text-primary-fg')}>
          {t.kind === 'error' ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{t.text}
        </div>
      ))}
    </div>
  )
}

export function ConfirmButton({ label, confirmLabel = 'Confirmer', onConfirm, variant = 'secondary', size = 'sm', icon }: { label: string; confirmLabel?: string; onConfirm: () => void; variant?: 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md'; icon?: ReactNode }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (armed) { const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t) } }, [armed])
  return armed
    ? <Button size={size} variant="danger" onClick={() => { setArmed(false); onConfirm() }}>{confirmLabel}</Button>
    : <Button size={size} variant={variant} onClick={() => setArmed(true)}>{icon}{label}</Button>
}
