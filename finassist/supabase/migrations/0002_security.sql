-- ════════════════════════════════════════════════════════════════════════════════
-- 0002 — Sécurité : Row Level Security, rôles, audit, RPC, limitation de débit.
-- Rôles : owner (tout), collaborator (lecture/écriture métier), accountant (LECTURE SEULE, données financières uniquement).
-- ════════════════════════════════════════════════════════════════════════════════

-- ─── Fonctions d'appartenance (SECURITY DEFINER : évitent la récursion de RLS sur workspace_members) ───
create or replace function public.has_role(ws uuid, roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any(roles))
$$;
create or replace function public.is_member(ws uuid) returns boolean language sql stable security definer set search_path = '' as $$ select public.has_role(ws, array['owner','collaborator','accountant']) $$;
create or replace function public.can_write(ws uuid) returns boolean language sql stable security definer set search_path = '' as $$ select public.has_role(ws, array['owner','collaborator']) $$;
create or replace function public.is_owner(ws uuid) returns boolean language sql stable security definer set search_path = '' as $$ select public.has_role(ws, array['owner']) $$;
revoke all on function public.has_role(uuid, text[]) from public, anon;
revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.can_write(uuid) from public, anon;
revoke all on function public.is_owner(uuid) from public, anon;
grant execute on function public.has_role(uuid, text[]), public.is_member(uuid), public.can_write(uuid), public.is_owner(uuid) to authenticated;

-- ─── Activation de la RLS partout ───
do $$
declare t text;
begin
  foreach t in array array['profiles','workspaces','workspace_members','companies','financial_accounts','integrations','import_batches','documents','document_extractions',
    'invoices','invoice_lines','transactions','reconciliation_matches','reconciliation_allocations','anomalies','reminders','tax_settings','tax_rule_versions',
    'financial_reports','assistant_conversations','assistant_messages','audit_logs','user_settings','rate_limits']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

-- ─── Tables de données financières : lecture membres (comptable inclus), écriture owner/collaborator ───
do $$
declare t text;
begin
  foreach t in array array['companies','financial_accounts','import_batches','documents','document_extractions','invoices','invoice_lines','transactions',
    'reconciliation_matches','reconciliation_allocations','anomalies','reminders','tax_settings','financial_reports']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write(workspace_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write(workspace_id)) with check (public.can_write(workspace_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_write(workspace_id))', t || '_delete', t);
  end loop;
end $$;

-- ─── Tables privées (le comptable n'y a pas accès) ───
create policy integrations_all on public.integrations for all to authenticated using (public.can_write(workspace_id)) with check (public.can_write(workspace_id));
create policy conv_select on public.assistant_conversations for select to authenticated using (user_id = (select auth.uid()) and public.can_write(workspace_id));
create policy conv_insert on public.assistant_conversations for insert to authenticated with check (user_id = (select auth.uid()) and public.can_write(workspace_id));
create policy conv_delete on public.assistant_conversations for delete to authenticated using (user_id = (select auth.uid()));
create policy msg_select on public.assistant_messages for select to authenticated using (
  public.can_write(workspace_id) and exists (select 1 from public.assistant_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy msg_insert on public.assistant_messages for insert to authenticated with check (
  public.can_write(workspace_id) and exists (select 1 from public.assistant_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));

-- ─── Espaces, membres, profils ───
create policy workspaces_select on public.workspaces for select to authenticated using (public.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));
create policy workspaces_delete on public.workspaces for delete to authenticated using (public.is_owner(id));
-- Pas de policy INSERT : un espace se crée uniquement via create_workspace().

create policy members_select on public.workspace_members for select to authenticated using (public.is_member(workspace_id) or user_id = (select auth.uid()));
create policy members_insert on public.workspace_members for insert to authenticated with check (public.is_owner(workspace_id));
create policy members_update on public.workspace_members for update to authenticated using (public.is_owner(workspace_id)) with check (public.is_owner(workspace_id));
create policy members_delete on public.workspace_members for delete to authenticated using (public.is_owner(workspace_id) or user_id = (select auth.uid()));

create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy user_settings_all on public.user_settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Règles fiscales : lecture pour tout utilisateur connecté, modification réservée au service (aucune policy d'écriture).
create policy tax_rules_select on public.tax_rule_versions for select to authenticated using (true);
-- Journal d'audit : lecture par le propriétaire uniquement ; jamais modifiable par les clients.
create policy audit_select on public.audit_logs for select to authenticated using (workspace_id is not null and public.is_owner(workspace_id));
-- rate_limits : aucune policy → inaccessible aux clients (RLS = refus par défaut).

-- ─── Droits d'API : on retire tout aux anonymes, on accorde le strict nécessaire aux connectés ───
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.tax_rule_versions, public.audit_logs, public.rate_limits from authenticated;
revoke insert on public.workspaces from authenticated;
revoke all on public.rate_limits from authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ─── Création d'un espace (propriétaire + société vide + réglages) ───
create or replace function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); ws uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.workspaces (name, created_by) values (left(coalesce(nullif(trim(p_name), ''), 'Mon espace'), 200), uid) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, uid, 'owner');
  insert into public.companies (workspace_id, company_name) values (ws, left(coalesce(p_name, ''), 200));
  insert into public.tax_settings (workspace_id) values (ws);
  insert into public.user_settings (user_id, default_workspace_id) values (uid, ws)
    on conflict (user_id) do update set default_workspace_id = coalesce(public.user_settings.default_workspace_id, excluded.default_workspace_id);
  insert into public.audit_logs (workspace_id, user_id, action, entity, entity_id) values (ws, uid, 'create', 'workspace', ws::text);
  return ws;
end $$;
revoke all on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

-- ─── Audit : qui a modifié quoi (colonnes + anciennes valeurs) — traçabilité des corrections et rapprochements ───
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; eid text; detail jsonb := '{}'::jsonb; k text; newj jsonb; oldj jsonb;
begin
  if tg_op = 'DELETE' then oldj := to_jsonb(old); ws := nullif(oldj ->> 'workspace_id', '')::uuid; eid := oldj ->> 'id'; detail := jsonb_build_object('deleted', true);
  elsif tg_op = 'INSERT' then newj := to_jsonb(new); ws := nullif(newj ->> 'workspace_id', '')::uuid; eid := newj ->> 'id';
  else
    newj := to_jsonb(new); oldj := to_jsonb(old); ws := nullif(newj ->> 'workspace_id', '')::uuid; eid := newj ->> 'id';
    for k in select jsonb_object_keys(newj) loop
      if newj -> k is distinct from oldj -> k and k not in ('updated_at') then detail := detail || jsonb_build_object(k, jsonb_build_object('from', oldj -> k, 'to', newj -> k)); end if;
    end loop;
    if detail = '{}'::jsonb then return new; end if;
  end if;
  -- Suppression en cascade d'un espace : le journal de l'espace disparaît avec lui, rien à tracer.
  if ws is not null and not exists (select 1 from public.workspaces w where w.id = ws) then return coalesce(new, old); end if;
  insert into public.audit_logs (workspace_id, user_id, action, entity, entity_id, detail) values (ws, (select auth.uid()), lower(tg_op), tg_table_name, eid, detail);
  return coalesce(new, old);
end $$;
revoke all on function public.audit_row() from public, anon, authenticated;

create trigger audit_matches after insert or update or delete on public.reconciliation_matches for each row execute function public.audit_row();
create trigger audit_allocations after insert or update or delete on public.reconciliation_allocations for each row execute function public.audit_row();
create trigger audit_invoices after update or delete on public.invoices for each row execute function public.audit_row();
create trigger audit_documents after update or delete on public.documents for each row execute function public.audit_row();
create trigger audit_transactions after update or delete on public.transactions for each row execute function public.audit_row();
create trigger audit_members after insert or update or delete on public.workspace_members for each row execute function public.audit_row();
create trigger audit_company after update on public.companies for each row execute function public.audit_row();

-- ─── Limitation de débit (appelée par les Edge Functions avec le JWT de l'utilisateur) ───
create or replace function public.consume_rate_limit(p_bucket text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); w timestamptz; n int;
begin
  if uid is null then return false; end if;
  w := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits (user_id, bucket, window_start, hits) values (uid, p_bucket, w, 1)
    on conflict (user_id, bucket, window_start) do update set hits = public.rate_limits.hits + 1 returning hits into n;
  delete from public.rate_limits where window_start < now() - interval '2 days';
  return n <= p_max;
end $$;
revoke all on function public.consume_rate_limit(text, int, int) from public, anon;
grant execute on function public.consume_rate_limit(text, int, int) to authenticated;

-- ─── RGPD : export complet des données d'un espace (propriétaire uniquement) ───
create or replace function public.export_workspace_data(p_workspace uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; t text; part jsonb;
begin
  if not public.is_owner(p_workspace) then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object('workspace', to_jsonb(w)) into r from public.workspaces w where w.id = p_workspace;
  foreach t in array array['workspace_members','companies','financial_accounts','import_batches','documents','document_extractions','invoices','invoice_lines','transactions',
    'reconciliation_matches','reconciliation_allocations','anomalies','reminders','tax_settings','financial_reports','audit_logs']
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.workspace_id = $1', t) into part using p_workspace;
    r := r || jsonb_build_object(t, part);
  end loop;
  return r;
end $$;
revoke all on function public.export_workspace_data(uuid) from public, anon;
grant execute on function public.export_workspace_data(uuid) to authenticated;

-- ─── RGPD : suppression définitive des données d'un espace (cascade sur toutes les tables). ───
-- Les fichiers du Storage sont supprimés par l'Edge Function `delete-account` (le Storage ne se purge pas en SQL).
create or replace function public.purge_workspace(p_workspace uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner(p_workspace) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.workspaces where id = p_workspace;
end $$;
revoke all on function public.purge_workspace(uuid) from public, anon;
grant execute on function public.purge_workspace(uuid) to authenticated;

-- ─── Politique de conservation : suppression des transactions/documents plus anciens que retention_months ───
-- À planifier avec pg_cron (extension Supabase), par exemple :
--   select cron.schedule('retention', '0 3 * * 0', $$ select public.apply_retention() $$);
create or replace function public.apply_retention() returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; c int;
begin
  delete from public.transactions t using public.workspaces w where t.workspace_id = w.id and t.date < (current_date - make_interval(months => w.retention_months));
  get diagnostics c = row_count; n := n + c;
  delete from public.invoices i using public.workspaces w where i.workspace_id = w.id and i.issue_date < (current_date - make_interval(months => w.retention_months));
  get diagnostics c = row_count; n := n + c;
  return n;
end $$;
revoke all on function public.apply_retention() from public, anon, authenticated;
