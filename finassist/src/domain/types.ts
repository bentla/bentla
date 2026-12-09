// Tous les montants sont des ENTIERS en centimes. Les dates sont des chaînes ISO « YYYY-MM-DD ».

export type DocStatus = 'pending' | 'analyzing' | 'analyzed' | 'needs_review' | 'validated' | 'error'
export type DocKind = 'purchase_invoice' | 'sales_invoice' | 'receipt' | 'credit_note' | 'other' | 'unknown'

export interface VatLine { rate: number | null; baseCents: number | null; vatCents: number | null }

export interface Extraction {
  documentType: DocKind
  supplierName: string | null
  customerName: string | null
  invoiceNumber: string | null
  issueDate: string | null
  dueDate: string | null
  totalHtCents: number | null
  totalTtcCents: number | null
  vatCents: number | null
  vatRate: number | null
  vatBreakdown: VatLine[]
  currency: string | null
  suggestedCategory: string | null
  paymentMethod: string | null
  paymentReference: string | null
  vatNumber: string | null
  confidence: number
  notes: string | null
}

export interface Correction { at: string; field: string; from: unknown; to: unknown }

export interface DocumentRecord {
  id: string
  name: string
  mimeType: string
  size: number
  status: DocStatus
  uploadedAt: string
  storagePath: string | null
  contentHash: string | null
  extraction: Extraction | null
  errorMessage: string | null
  invoiceId: string | null
  corrections: Correction[]
  demo?: boolean
}

export type Direction = 'sale' | 'purchase'

export interface Invoice {
  id: string
  direction: Direction
  number: string | null
  partyName: string
  vatNumber: string | null
  issueDate: string | null
  dueDate: string | null
  totalHtCents: number | null
  vatCents: number | null
  totalTtcCents: number | null
  currency: string
  vatBreakdown: VatLine[]
  category: string | null
  documentId: string | null
  cancelled: boolean
  paymentReference: string | null
  createdAt: string
}

export type TxType = 'sale' | 'refund' | 'payout' | 'transfer' | 'expense' | 'fee' | 'other'
export type TxSource = 'bank' | 'stripe' | 'paypal' | 'other'

export interface Transaction {
  id: string
  date: string
  label: string
  amountCents: number // brut, signé (+ entrée / − sortie)
  currency: string
  type: TxType
  source: TxSource
  accountId: string | null
  externalRef: string | null
  feeCents: number // frais prélevés par la plateforme (positif)
  netCents: number
  category: string | null
  batchId: string | null
  dedupeKey: string
  receiptNotNeeded: boolean
  snoozedUntil: string | null
  flags: string[] // ex. « type_inconnu », « devise_differente »
}

export type MatchStatus = 'confirmed' | 'proposed' | 'ambiguous' | 'rejected'

export interface Allocation { invoiceId: string; amountCents: number }

export interface Match {
  id: string
  transactionId: string
  status: MatchStatus
  score: number
  reasons: string[]
  allocations: Allocation[]
  origin: 'auto' | 'user'
  createdAt: string
  decidedAt: string | null
}

export type ReminderLevel = 'before' | 'first' | 'second' | 'firm'
export interface Reminder {
  id: string
  invoiceId: string
  level: ReminderLevel
  subject: string
  body: string
  createdAt: string
  markedSentAt: string | null
}

export interface FinancialAccount {
  id: string
  name: string
  kind: TxSource
  currency: string
  openingBalanceCents: number | null
}

export interface ImportBatch {
  id: string
  filename: string
  source: TxSource
  accountId: string | null
  importedAt: string
  rowCount: number
  insertedCount: number
  duplicateCount: number
  skippedCount: number
}

export type LegalStatus = 'micro_entrepreneur' | 'ei' | 'eurl' | 'sasu' | 'sarl' | 'sas' | 'association' | 'other'
export type TaxRegime = 'micro' | 'reel_simplifie' | 'reel_normal' | 'unknown'
export type VatRegime = 'franchise' | 'reel_simplifie' | 'reel_normal' | 'unknown'
export type VatBasis = 'debits' | 'encaissements' | 'unknown'
export type Activity = 'vente_marchandises' | 'prestation_services' | 'liberal' | 'artisan' | 'autre'
export type Goal = 'time' | 'expenses' | 'invoices' | 'client_payments' | 'charges' | 'accountant'
export type AccountantState = 'yes' | 'no' | 'soon'

export interface CompanyProfile {
  firstName: string
  lastName: string
  companyName: string
  country: string
  legalStatus: LegalStatus
  taxRegime: TaxRegime
  activity: Activity
  vatSubject: boolean
  vatRegime: VatRegime | null
  vatBasis: VatBasis
  hasAccountant: AccountantState
  goal: Goal
  onboarded: boolean
}

export interface MatchConfig {
  autoConfirmScore: number
  proposeScore: number
  ambiguityGap: number
  dateWindowBeforeDays: number
  dateWindowAfterDays: number
  weights: { amount: number; date: number; supplier: number; reference: number }
}

export interface AuditEntry { id: string; at: string; action: string; entity: string; entityId: string | null; detail?: string }

export interface AppSettings {
  match: MatchConfig
  contributionRateOverride: number | null // en % — priorité sur la règle
  vatPeriodDays: 30 | 90
}

export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: string
  sources?: SourceRef[]
  actions?: AssistantAction[]
  draft?: { subject?: string; body: string }
}
export interface SourceRef { kind: 'transaction' | 'invoice' | 'document'; id: string; label: string }
export interface AssistantAction { label: string; to: string }

export interface AppData {
  company: CompanyProfile | null
  accounts: FinancialAccount[]
  batches: ImportBatch[]
  documents: DocumentRecord[]
  invoices: Invoice[]
  transactions: Transaction[]
  matches: Match[]
  reminders: Reminder[]
  dismissedAnomalies: Record<string, string>
  audit: AuditEntry[]
  settings: AppSettings
  messages: AssistantMessage[]
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  autoConfirmScore: 95,
  proposeScore: 60,
  ambiguityGap: 10,
  dateWindowBeforeDays: 10,
  dateWindowAfterDays: 75,
  weights: { amount: 50, date: 15, supplier: 25, reference: 30 },
}

export const DEFAULT_SETTINGS: AppSettings = {
  match: DEFAULT_MATCH_CONFIG,
  contributionRateOverride: null,
  vatPeriodDays: 90,
}

export const emptyData = (): AppData => ({
  company: null, accounts: [], batches: [], documents: [], invoices: [], transactions: [],
  matches: [], reminders: [], dismissedAnomalies: {}, audit: [], settings: DEFAULT_SETTINGS, messages: [],
})
