-- Row Level Security, privilèges et stockage.
-- Principe : tout est interdit par défaut, puis ouvert table par table.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  -- Lecture par tout membre.
  foreach t in array array['companies','contacts','services','pricing_rules','forms','form_fields','quote_requests','quotes','quote_items',
    'quote_versions','appointments','integration_connections','email_templates','workflows','workflow_runs','email_threads','email_messages','attachments','activity_logs'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated using (app.is_member(org_id))', t);
  end loop;

  -- Données opérationnelles : écriture par les membres, suppression par les responsables.
  foreach t in array array['companies','contacts','quote_requests','quotes','quote_items','appointments'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy member_insert on public.%I for insert to authenticated with check (app.can_write(org_id))', t);
    execute format('create policy member_update on public.%I for update to authenticated using (app.can_write(org_id)) with check (app.can_write(org_id))', t);
    execute format('create policy delete_rows on public.%I for delete to authenticated using (app.%s(org_id))', t, case when t = 'quote_items' then 'can_write' else 'is_admin' end);
  end loop;

  -- Configuration : responsables uniquement.
  foreach t in array array['services','pricing_rules','forms','form_fields','email_templates'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_write on public.%I for all to authenticated using (app.is_admin(org_id)) with check (app.is_admin(org_id))', t);
  end loop;
end $$;

grant update on public.workflows to authenticated;
create policy admin_update on public.workflows for update to authenticated using (app.is_admin(org_id)) with check (app.is_admin(org_id));

grant select on public.organizations to authenticated;
grant update (name, settings, qualification) on public.organizations to authenticated;
create policy member_read on public.organizations for select to authenticated using (app.is_member(id));
create policy admin_update on public.organizations for update to authenticated using (app.is_admin(id)) with check (app.is_admin(id));

grant select on public.users to authenticated;
grant update (full_name) on public.users to authenticated;
create policy read_colleagues on public.users for select to authenticated using (id = (select auth.uid()) or app.shares_org(id));
create policy update_self on public.users for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Aucune insertion directe : une adhésion naît d'une création d'organisation ou d'une invitation acceptée.
grant select, update, delete on public.memberships to authenticated;
create policy member_read on public.memberships for select to authenticated using (app.is_member(org_id));
create policy admin_update on public.memberships for update to authenticated using (app.is_admin(org_id)) with check (app.is_admin(org_id));
create policy admin_delete on public.memberships for delete to authenticated using (app.is_admin(org_id) or user_id = (select auth.uid()));

grant select (id, org_id, email, role, expires_at, accepted_at, created_at) on public.invitations to authenticated;
grant insert (org_id, email, role, token_hash, created_by), delete on public.invitations to authenticated;
create policy admin_all on public.invitations for all to authenticated using (app.is_admin(org_id)) with check (app.is_admin(org_id) and created_by = (select auth.uid()));

-- Fonctions : rien n'est exécutable sans autorisation explicite.
grant usage on schema app to authenticated, service_role;
revoke all on all functions in schema app from public, anon, authenticated;
grant execute on function app.has_role(uuid, text[]), app.is_member(uuid), app.can_write(uuid), app.is_admin(uuid), app.shares_org(uuid) to authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.log_activity(uuid, text, text, uuid, jsonb), public.save_quote(uuid, uuid, jsonb, jsonb), public.save_form(uuid, uuid, jsonb, jsonb),
  public.dashboard_kpis(uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.provision_organization(text, text, jsonb), public.accept_invitation(text), public.erase_contact(uuid) to authenticated;
grant execute on function public.claim_workflow_runs(uuid, int), public.check_rate_limit(text, int, int) to service_role;
grant execute on function public.form_allowed_origins(text) to anon, authenticated, service_role;

-- Stockage : bucket privé, chemins préfixés par l'organisation. Les écritures passent par des URL signées côté serveur.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760,
  array['image/jpeg','image/png','image/webp','image/heic','application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
create policy adv_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and exists (select 1 from public.attachments a where a.storage_path = name and app.is_member(a.org_id)));
