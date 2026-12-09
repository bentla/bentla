import { formatMoney } from '../domain/money.ts'
import { Badge, type Tone } from './ui.tsx'
import type { DocStatus } from '../domain/types.ts'
import type { InvoiceStatus, ReconStatus } from '../domain/derive.ts'
import { RECON_LABEL } from '../domain/derive.ts'
import { cn } from '../lib/utils.ts'

export const Money = ({ cents, currency = 'EUR', sign, className }: { cents: number | null | undefined; currency?: string; sign?: boolean; className?: string }) => (
  <span className={cn('tabular whitespace-nowrap', className)}>{formatMoney(cents, currency, { sign })}</span>
)

export const DOC_STATUS: Record<DocStatus, { label: string; tone: Tone }> = {
  pending: { label: 'En attente', tone: 'neutral' }, analyzing: { label: 'En cours d\'analyse', tone: 'info' }, analyzed: { label: 'Analysé', tone: 'info' },
  needs_review: { label: 'À vérifier', tone: 'warning' }, validated: { label: 'Validé', tone: 'success' }, error: { label: 'Erreur de traitement', tone: 'danger' },
}
export const DocStatusBadge = ({ status }: { status: DocStatus }) => <Badge tone={DOC_STATUS[status].tone}>{DOC_STATUS[status].label}</Badge>

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  pending: { label: 'En attente de paiement', tone: 'neutral' }, partial: { label: 'Partiellement payée', tone: 'info' }, paid: { label: 'Payée', tone: 'success' },
  overdue: { label: 'En retard', tone: 'danger' }, cancelled: { label: 'Annulée', tone: 'neutral' }, to_check: { label: 'À vérifier', tone: 'warning' },
}
export const InvoiceStatusBadge = ({ status }: { status: InvoiceStatus }) => <Badge tone={INVOICE_STATUS[status].tone}>{INVOICE_STATUS[status].label}</Badge>

const RECON_TONE: Record<ReconStatus, Tone> = { confirmed: 'success', proposed: 'info', ambiguous: 'warning', missing_receipt: 'danger', to_review: 'warning', no_receipt_needed: 'neutral', snoozed: 'neutral' }
export const ReconBadge = ({ status }: { status: ReconStatus }) => <Badge tone={RECON_TONE[status]}>{RECON_LABEL[status]}</Badge>

export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}</div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
)

export const TYPE_LABEL: Record<import('../domain/types.ts').TxType, string> = {
  sale: 'Recette', refund: 'Remboursement', payout: 'Versement plateforme', transfer: 'Transfert interne', expense: 'Dépense', fee: 'Frais', other: 'Autre',
}
export const SOURCE_LABEL: Record<import('../domain/types.ts').TxSource, string> = { bank: 'Banque', stripe: 'Stripe', paypal: 'PayPal', other: 'Autre' }
