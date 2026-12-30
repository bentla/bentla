-- ADV Manager : tables, contraintes et index.
create extension if not exists btree_gist with schema extensions;
create schema if not exists app;

-- ───────────── Organisations et accès ─────────────
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9])*$' and length(slug) <= 60),
  sector text not null default 'custom',
  is_demo boolean not null default false,
  -- Coordonnées et mentions affichées sur les devis, disponibilités de visite, adresse d'alerte.
  settings jsonb not null default '{}',
  -- Règles déterministes : zones, champs requis, urgence, visite technique.
  qualification jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','member','viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on public.memberships(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('admin','member','viewer')),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index on public.invitations(org_id, email) where accepted_at is null;

-- ───────────── CRM ─────────────
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create unique index companies_name_uq on public.companies(org_id, lower(name));

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid,
  name text not null default '',
  email text check (email = lower(email)),
  phone text,
  unsubscribed_at timestamptz,
  erased_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete set null (company_id)
);
create unique index contacts_email_uq on public.contacts(org_id, email) where email is not null;
create index on public.contacts(company_id);

-- ───────────── Configuration métier ─────────────
create table public.services (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  description text not null default '',
  keywords text[] not null default '{}',
  requires_visit boolean not null default false,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, key)
);

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  service_id uuid not null,
  name text not null,
  billing_model text not null check (billing_model in ('hourly','per_unit','flat')),
  unit_price_cents bigint not null check (unit_price_cents > 0),
  unit_label text not null default 'm²',
  quantity_field text,                       -- clé du champ de formulaire (ex. surface)
  units_per_hour numeric(10,2) check (units_per_hour > 0), -- cadence, pour le tarif horaire
  coefficient numeric(6,3) not null default 1 check (coefficient > 0),
  frequency_field text,
  frequencies jsonb not null default '{}',   -- { valeur: { occurrences, period } }
  travel_fee_cents bigint not null default 0 check (travel_fee_cents >= 0),
  minimum_cents bigint not null default 0 check (minimum_cents >= 0),
  vat_rate numeric(5,2) not null check (vat_rate between 0 and 100),
  discounts jsonb not null default '[]',     -- [{ min_occurrences, percent }]
  conditions jsonb not null default '[]',
  priority int not null default 0,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (service_id, org_id) references public.services(id, org_id) on delete cascade,
  check (billing_model <> 'per_unit' or quantity_field is not null),
  check (billing_model <> 'hourly' or (quantity_field is not null))
);
create index on public.pricing_rules(org_id, service_id) where active;

create table public.forms (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  public_key text not null unique default replace(gen_random_uuid()::text, '-', ''),
  title text not null default 'Demande de devis',
  intro text not null default '',
  success_message text not null default 'Votre demande a bien été reçue.',
  privacy_notice text not null default '',
  steps text[] not null default array['Votre demande'] check (cardinality(steps) >= 1),
  accent_color text not null default '#1d4ed8' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  allowed_origins text[] not null default '{}',
  is_default boolean not null default false,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create unique index forms_default_uq on public.forms(org_id) where is_default;

create table public.form_fields (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  form_id uuid not null,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  label text not null,
  type text not null check (type in ('text','textarea','email','tel','number','select','multiselect','date','files')),
  role text check (role in ('contact_name','contact_email','contact_phone','company_name','address','postal_code','service','frequency','start_date','description')),
  step int not null default 0 check (step >= 0),
  position int not null default 0,
  required boolean not null default false,
  help text not null default '',
  unit text not null default '',
  options jsonb not null default '[]',       -- [{ value, label }]
  visible_if jsonb not null default '[]',    -- conditions cumulatives
  created_at timestamptz not null default now(),
  unique (form_id, key),
  foreign key (form_id, org_id) references public.forms(id, org_id) on delete cascade
);
create unique index form_fields_role_uq on public.form_fields(form_id, role) where role is not null;

-- ───────────── Demandes ─────────────
create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  reference text not null default '',
  form_id uuid,
  contact_id uuid,
  company_id uuid,
  service_id uuid,
  assigned_to uuid references public.users(id) on delete set null,
  source text not null check (source in ('form','email','manual')),
  status text not null default 'new' check (status in ('new','missing_info','qualified','visit_to_schedule','quote_to_prepare','quote_sent','awaiting_reply','accepted','refused')),
  answers jsonb not null default '{}',
  suggestions jsonb not null default '[]',   -- valeurs lues par l'IA, à confirmer
  email_norm text,
  phone_norm text,
  company_norm text,
  postal_code text,
  completeness int not null default 0 check (completeness between 0 and 100),
  missing_fields text[] not null default '{}',
  in_service_area boolean,                   -- null = indéterminé
  is_urgent boolean not null default false,
  requires_visit boolean not null default false,
  visit_override boolean,                    -- décision humaine, prioritaire sur les règles
  duplicate_of uuid,
  duplicate_dismissed boolean not null default false,
  needs_review boolean not null default false,
  review_reasons text[] not null default '{}',
  idempotency_key text,
  status_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, reference),
  unique (org_id, idempotency_key),
  foreign key (form_id, org_id) references public.forms(id, org_id) on delete set null (form_id),
  foreign key (contact_id, org_id) references public.contacts(id, org_id) on delete set null (contact_id),
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete set null (company_id),
  foreign key (service_id, org_id) references public.services(id, org_id) on delete set null (service_id),
  foreign key (duplicate_of, org_id) references public.quote_requests(id, org_id) on delete set null (duplicate_of)
);
create index on public.quote_requests(org_id, status, created_at desc);
create index on public.quote_requests(org_id, created_at desc);
create index on public.quote_requests(org_id, email_norm);
create index on public.quote_requests(org_id, phone_norm);
create index on public.quote_requests(org_id, company_norm);
create index on public.quote_requests(contact_id);

-- ───────────── Devis ─────────────
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  request_id uuid,
  contact_id uuid,
  number text not null default '',
  kind text not null default 'quote' check (kind in ('estimate','quote')),
  status text not null default 'draft' check (status in ('draft','approved','sent','accepted','refused','expired')),
  version int not null default 1,
  title text not null default '',
  notes text not null default '',
  billing_period text not null default 'once' check (billing_period in ('once','month')),
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  vat_cents bigint not null default 0,
  total_cents bigint not null default 0,
  valid_until date,
  contract_end_date date,
  is_demo boolean not null default false,
  approved_by uuid references public.users(id) on delete set null,
  approved_at timestamptz,
  sent_at timestamptz,
  decided_at timestamptz,
  decision_note text not null default '',
  decision_source text check (decision_source in ('link','email','manual')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, number),
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete set null (request_id),
  foreign key (contact_id, org_id) references public.contacts(id, org_id) on delete set null (contact_id)
);
create index on public.quotes(org_id, status, created_at desc);
create index on public.quotes(request_id);
create index on public.quotes(contact_id);
create index on public.quotes(org_id, contract_end_date) where status = 'accepted' and contract_end_date is not null;

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null,
  position int not null default 0,
  description text not null check (length(trim(description)) > 0),
  quantity numeric(12,3) not null check (quantity > 0),
  unit text not null default '',
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  vat_rate numeric(5,2) not null check (vat_rate between 0 and 100),
  line_total_cents bigint generated always as (round(quantity * unit_price_cents * (100 - discount_percent) / 100)::bigint) stored,
  foreign key (quote_id, org_id) references public.quotes(id, org_id) on delete cascade
);
create index on public.quote_items(quote_id, position);

create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null,
  version int not null,
  snapshot jsonb not null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (quote_id, version),
  foreign key (quote_id, org_id) references public.quotes(id, org_id) on delete cascade
);

-- ───────────── Rendez-vous ─────────────
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  request_id uuid not null,
  contact_id uuid,
  assigned_to uuid references public.users(id) on delete set null,
  status text not null default 'proposed' check (status in ('proposed','confirmed','done','cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  confirmed_at timestamptz,                  -- dernière confirmation (réservation ou déplacement)
  proposed_slots jsonb not null default '[]', -- [{ start, end }]
  location text not null default '',
  provider text not null default 'internal' check (provider in ('internal','google','microsoft','calcom')),
  external_id text,
  sync_error text,
  report jsonb,                              -- { summary, answers, completed_at }
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, provider, external_id),
  check (status = 'proposed' or status = 'cancelled' or (starts_at is not null and ends_at > starts_at)),
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete cascade,
  foreign key (contact_id, org_id) references public.contacts(id, org_id) on delete set null (contact_id),
  -- Un même intervenant ne peut pas avoir deux visites confirmées qui se chevauchent.
  constraint appointments_no_overlap exclude using gist (
    org_id with =, (coalesce(assigned_to, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'confirmed')
);
create index on public.appointments(org_id, starts_at);
create index on public.appointments(request_id);

-- ───────────── Intégrations ─────────────
create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('google','microsoft','calcom')),
  status text not null default 'active' check (status in ('active','error')),
  account_email text not null default '',
  config jsonb not null default '{}',
  last_synced_at timestamptz,
  last_error text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, provider)
);

-- Jetons OAuth et secrets chiffrés (AES-256-GCM côté application). Aucun accès hors service_role.
create table public.integration_secrets (
  connection_id uuid primary key references public.integration_connections(id) on delete cascade,
  ciphertext text not null,
  updated_at timestamptz not null default now()
);

-- ───────────── Automatisations ─────────────
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null,
  subject text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  unique (org_id, key)
);

create table public.workflows (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key in ('request_confirmation','missing_info','untreated_alert','quote_followup','appointment_confirmation','appointment_reminder','contract_renewal')),
  enabled boolean not null default false,
  mode text not null default 'simulation' check (mode in ('simulation','live')),
  approval_required boolean not null default true,
  delay_hours int not null default 0 check (delay_hours between 0 and 8760),
  repeat_hours int not null default 72 check (repeat_hours between 1 and 8760),
  max_attempts int not null default 1 check (max_attempts between 1 and 10),
  enabled_at timestamptz,
  activated_by uuid references public.users(id) on delete set null,
  unique (id, org_id),
  unique (org_id, key)
);

create table public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null,
  workflow_key text not null,
  dedupe_key text not null,
  attempt int not null default 1,
  status text not null default 'scheduled' check (status in ('scheduled','awaiting_approval','processing','sent','simulated','cancelled','failed')),
  approved boolean not null default false,
  scheduled_for timestamptz not null,
  request_id uuid,
  quote_id uuid,
  appointment_id uuid,
  contact_id uuid,
  tries int not null default 0,
  claimed_at timestamptz,
  executed_at timestamptz,
  stop_reason text,
  error text,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, dedupe_key),
  foreign key (workflow_id, org_id) references public.workflows(id, org_id) on delete cascade,
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete cascade,
  foreign key (quote_id, org_id) references public.quotes(id, org_id) on delete cascade,
  foreign key (appointment_id, org_id) references public.appointments(id, org_id) on delete cascade,
  foreign key (contact_id, org_id) references public.contacts(id, org_id) on delete set null (contact_id)
);
create index workflow_runs_due on public.workflow_runs(scheduled_for) where status in ('scheduled','processing');
create index on public.workflow_runs(org_id, created_at desc);
create index on public.workflow_runs(request_id);
create index on public.workflow_runs(quote_id);
create index on public.workflow_runs(appointment_id);

-- ───────────── Emails ─────────────
create table public.email_threads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null,
  provider_thread_id text not null,
  request_id uuid,
  contact_id uuid,
  subject text not null default '',
  last_message_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, provider, provider_thread_id),
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete set null (request_id),
  foreign key (contact_id, org_id) references public.contacts(id, org_id) on delete set null (contact_id)
);
create index on public.email_threads(request_id);

create table public.email_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  thread_id uuid not null,
  provider text not null,
  provider_message_id text not null,
  rfc_message_id text,
  direction text not null check (direction in ('inbound','outbound')),
  status text not null check (status in ('received','sending','sent','simulated','delivered','bounced','failed')),
  from_email text not null default '',
  from_name text not null default '',
  to_email text not null default '',
  subject text not null default '',
  body_text text not null default '',
  classification text check (classification in ('quote_request','quote_reply','modification','acceptance','refusal','other')),
  confidence numeric(3,2),
  extraction jsonb not null default '[]',
  analyzer text,                             -- 'openai' ou 'simulation'
  review_status text not null default 'none' check (review_status in ('none','pending','approved','dismissed')),
  review_reason text,
  reviewed_by uuid references public.users(id) on delete set null,
  request_id uuid,
  quote_id uuid,
  workflow_run_id uuid references public.workflow_runs(id) on delete set null,
  template_key text,
  error text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, provider, provider_message_id),
  foreign key (thread_id, org_id) references public.email_threads(id, org_id) on delete cascade,
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete set null (request_id),
  foreign key (quote_id, org_id) references public.quotes(id, org_id) on delete set null (quote_id)
);
create index on public.email_messages(org_id, occurred_at desc);
create index on public.email_messages(org_id, review_status) where review_status = 'pending';
create index on public.email_messages(org_id, rfc_message_id);
create index on public.email_messages(request_id);
create index on public.email_messages(thread_id);
create unique index on public.email_messages(workflow_run_id) where workflow_run_id is not null;

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  form_id uuid,
  request_id uuid,
  appointment_id uuid,
  message_id uuid,
  storage_path text not null unique,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'pending' check (status in ('pending','ready')),
  created_at timestamptz not null default now(),
  foreign key (form_id, org_id) references public.forms(id, org_id) on delete set null (form_id),
  foreign key (request_id, org_id) references public.quote_requests(id, org_id) on delete cascade,
  foreign key (appointment_id, org_id) references public.appointments(id, org_id) on delete cascade,
  foreign key (message_id, org_id) references public.email_messages(id, org_id) on delete set null (message_id)
);
create index on public.attachments(request_id);
create index on public.attachments(created_at) where status = 'pending';

-- ───────────── Journal et technique ─────────────
create table public.activity_logs (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid,
  actor_type text not null default 'system' check (actor_type in ('user','prospect','system')),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.activity_logs(org_id, created_at desc);
create index on public.activity_logs(entity_id, created_at desc);

create table public.org_counters (
  org_id uuid not null references public.organizations(id) on delete cascade,
  prefix text not null,
  year int not null,
  value int not null,
  primary key (org_id, prefix, year)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);
