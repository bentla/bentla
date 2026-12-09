-- ════════════════════════════════════════════════════════════════════════════════
-- 0005 — Inscriptions à la bêta (formulaire de la landing page).
-- Insertion anonyme uniquement (jamais de lecture publique) ; contraintes strictes.
-- ════════════════════════════════════════════════════════════════════════════════
create table public.beta_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 5 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  profile text check (profile is null or char_length(profile) <= 40),
  consent boolean not null check (consent),
  created_at timestamptz not null default now()
);
create unique index beta_signups_email_key on public.beta_signups (lower(email));
alter table public.beta_signups enable row level security;
-- Aucune policy SELECT/UPDATE/DELETE : seul le service_role (back-office) lit la liste.
create policy beta_insert_anon on public.beta_signups for insert to anon, authenticated with check (consent);
revoke all on public.beta_signups from anon, authenticated;
grant insert on public.beta_signups to anon, authenticated;
