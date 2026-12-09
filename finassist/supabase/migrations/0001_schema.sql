-- ════════════════════════════════════════════════════════════════════════════════
-- 0001 — Schéma métier. Montants en CENTIMES (bigint) : jamais de flottants.
-- Toute donnée métier porte un workspace_id (isolation stricte, voir 0002 pour la RLS).
-- ════════════════════════════════════════════════════════════════════════════════

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text, last_name text,
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  created_by uuid references auth.users(id) on delete set null,
  retention_months int not null default 120 check (retention_months between 12 and 240),
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','collaborator','accountant')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

create table public.companies (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  first_name text, last_name text,
  company_name text not null default '',
  country text not null default 'FR' check (char_length(country) = 2),
  legal_status text not null default 'other',
  tax_regime text not null default 'unknown',
  activity text not null default 'autre',
  vat_subject boolean not null default false,
  vat_regime text check (vat_regime in ('franchise','reel_simplifie','reel_normal','unknown')),
  vat_basis text not null default 'unknown' check (vat_basis in ('debits','encaissements','unknown')),
  has_accountant text not null default 'no' check (has_accountant in ('yes','no','soon')),
  goal text not null default 'time',
  onboarded boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null, kind text not null check (kind in ('bank','stripe','paypal','other')),
  currency char(3) not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  opening_balance_cents bigint,
  created_at timestamptz not null default now()
);
create index financial_accounts_ws_idx on public.financial_accounts(workspace_id);

-- Prévu pour les phases ultérieures (Open Banking, Stripe/PayPal directs, Gmail/Outlook…). Aucun secret ici : les jetons vivent dans Vault.
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null, status text not null default 'disabled' check (status in ('disabled','pending','connected','error')),
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index integrations_ws_idx on public.integrations(workspace_id);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  filename text not null, source text not null check (source in ('bank','stripe','paypal','other')),
  account_id uuid references public.financial_accounts(id) on delete set null,
  imported_at timestamptz not null default now(),
  row_count int not null default 0, inserted_count int not null default 0, duplicate_count int not null default 0, skipped_count int not null default 0
);
create index import_batches_ws_idx on public.import_batches(workspace_id);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) <= 255),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  size bigint not null check (size > 0 and size <= 10485760),
  status text not null default 'pending' check (status in ('pending','analyzing','analyzed','needs_review','validated','error')),
  storage_path text, content_hash text, error_message text,
  invoice_id uuid,
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now()
);
create index documents_ws_status_idx on public.documents(workspace_id, status);
create index documents_hash_idx on public.documents(workspace_id, content_hash) where content_hash is not null;

create table public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  document_id uuid not null unique references public.documents(id) on delete cascade,
  data jsonb not null, confidence numeric(4,3) check (confidence between 0 and 1),
  model text, corrections jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index document_extractions_ws_idx on public.document_extractions(workspace_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  direction text not null check (direction in ('sale','purchase')),
  number text, party_name text not null, vat_number text,
  issue_date date, due_date date,
  total_ht_cents bigint, vat_cents bigint, total_ttc_cents bigint,
  currency char(3) not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  vat_breakdown jsonb not null default '[]'::jsonb,
  category text, document_id uuid references public.documents(id) on delete set null,
  cancelled boolean not null default false, payment_reference text,
  created_at timestamptz not null default now()
);
create index invoices_ws_dir_idx on public.invoices(workspace_id, direction, due_date);
create index invoices_number_idx on public.invoices(workspace_id, number);
create index invoices_document_idx on public.invoices(document_id);
alter table public.documents add constraint documents_invoice_fk foreign key (invoice_id) references public.invoices(id) on delete set null;

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text, quantity numeric(14,4), unit_price_cents bigint, vat_rate numeric(5,2), total_cents bigint
);
create index invoice_lines_invoice_idx on public.invoice_lines(invoice_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  date date not null, label text not null,
  amount_cents bigint not null, currency char(3) not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  type text not null check (type in ('sale','refund','payout','transfer','expense','fee','other')),
  source text not null check (source in ('bank','stripe','paypal','other')),
  account_id uuid references public.financial_accounts(id) on delete set null,
  external_ref text, fee_cents bigint not null default 0 check (fee_cents >= 0), net_cents bigint not null default 0,
  category text, batch_id uuid references public.import_batches(id) on delete set null,
  dedupe_key text not null,
  receipt_not_needed boolean not null default false, snoozed_until date,
  flags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);
create index transactions_ws_date_idx on public.transactions(workspace_id, date desc);
create index transactions_ws_type_idx on public.transactions(workspace_id, type);
create index transactions_batch_idx on public.transactions(batch_id);

create table public.reconciliation_matches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  status text not null check (status in ('confirmed','proposed','ambiguous','rejected')),
  score int not null default 0 check (score between 0 and 100),
  reasons jsonb not null default '[]'::jsonb,
  origin text not null default 'auto' check (origin in ('auto','user')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null
);
create index reconciliation_matches_ws_idx on public.reconciliation_matches(workspace_id, status);
create index reconciliation_matches_tx_idx on public.reconciliation_matches(transaction_id);

-- Une correspondance peut couvrir plusieurs factures (paiement groupé) ; montant négatif = remboursement.
create table public.reconciliation_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  match_id uuid not null references public.reconciliation_matches(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount_cents bigint not null
);
create index reconciliation_allocations_match_idx on public.reconciliation_allocations(match_id);
create index reconciliation_allocations_invoice_idx on public.reconciliation_allocations(invoice_id);

-- Les anomalies sont recalculées par le code ; cette table conserve les décisions de l'utilisateur (ignorée, résolue…).
create table public.anomalies (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  anomaly_key text not null, kind text,
  status text not null default 'dismissed' check (status in ('open','dismissed','resolved')),
  dismissed_at timestamptz, payload jsonb not null default '{}'::jsonb,
  primary key (workspace_id, anomaly_key)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  level text not null check (level in ('before','first','second','firm')),
  subject text not null, body text not null,
  created_at timestamptz not null default now(), marked_sent_at timestamptz
);
create index reminders_invoice_idx on public.reminders(invoice_id);
create index reminders_ws_idx on public.reminders(workspace_id);

create table public.tax_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  contribution_rate_override numeric(5,2) check (contribution_rate_override between 0 and 100),
  vat_period_days int not null default 90 check (vat_period_days in (30,90)),
  match_config jsonb not null default '{}'::jsonb
);

-- Règles fiscales VERSIONNÉES (pays, statut, régime, activité, date d'application). Lecture seule pour les utilisateurs.
create table public.tax_rule_versions (
  id text primary key,
  country char(2) not null,
  legal_statuses text[], tax_regime text, activity text,
  valid_from date not null, valid_to date,
  contribution_rate_pct numeric(5,2),
  label text not null, source text, needs_confirmation boolean not null default true
);

create table public.financial_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null default 'accountant_pack', period_from date, period_to date,
  storage_path text, summary jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index financial_reports_ws_idx on public.financial_reports(workspace_id);

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text, created_at timestamptz not null default now()
);
create index assistant_conversations_ws_idx on public.assistant_conversations(workspace_id, user_id);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null, sources jsonb not null default '[]'::jsonb, actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index assistant_messages_conv_idx on public.assistant_messages(conversation_id, created_at);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid, action text not null, entity text not null, entity_id text, detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index audit_logs_ws_idx on public.audit_logs(workspace_id, at desc);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light','dark','system')),
  locale text not null default 'fr', default_workspace_id uuid references public.workspaces(id) on delete set null
);

-- Limitation de débit des Edge Functions (aucun accès direct : voir consume_rate_limit)
create table public.rate_limits (
  user_id uuid not null, bucket text not null, window_start timestamptz not null, hits int not null default 0,
  primary key (user_id, bucket, window_start)
);
