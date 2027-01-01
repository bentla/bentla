-- Fonctions, garde-fous et automatismes portés par la base.

-- ───────────── Contrôle d'accès ─────────────
create function app.has_role(p_org uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.org_id = p_org and m.user_id = (select auth.uid()) and m.role = any(p_roles));
$$;
create function app.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role(p_org, array['owner','admin','member','viewer']);
$$;
create function app.can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role(p_org, array['owner','admin','member']);
$$;
create function app.is_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role(p_org, array['owner','admin']);
$$;
create function app.shares_org(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships a join public.memberships b using (org_id)
    where a.user_id = (select auth.uid()) and b.user_id = p_user);
$$;

-- ───────────── Journal ─────────────
create function app.log(p_org uuid, p_action text, p_type text, p_id uuid, p_details jsonb default '{}', p_actor_type text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_logs(org_id, actor_id, actor_type, action, entity_type, entity_id, details)
  values (p_org, auth.uid(), coalesce(p_actor_type, case when auth.uid() is null then 'system' else 'user' end),
          p_action, p_type, p_id, coalesce(p_details, '{}'));
$$;

-- Appelable par l'application pour les actions sans changement d'état (export, note…).
create function public.log_activity(p_org uuid, p_action text, p_type text, p_id uuid, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;
  if auth.uid() is not null and not app.can_write(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform app.log(p_org, left(p_action, 80), left(p_type, 40), p_id, p_details);
end $$;

-- ───────────── Utilisateurs ─────────────
create function app.on_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users(id, email, full_name)
  values (new.id, lower(new.email), left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120))
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create trigger on_auth_user after insert or update of email on auth.users
  for each row execute function app.on_auth_user();

-- Une organisation conserve toujours un propriétaire ; seul un propriétaire gère les propriétaires.
create function app.guard_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := coalesce(new.org_id, old.org_id);
begin
  if not exists (select 1 from public.organizations where id = v_org) then return coalesce(new, old); end if;
  if auth.uid() is not null and tg_op <> 'INSERT' and (old.role = 'owner' or (tg_op = 'UPDATE' and new.role = 'owner'))
     and not app.has_role(v_org, array['owner']) then
    raise exception 'Seul un propriétaire peut gérer les propriétaires' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.org_id <> old.org_id or new.user_id <> old.user_id) then
    raise exception 'Modification interdite' using errcode = '42501';
  end if;
  if tg_op <> 'INSERT' and old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    -- Verrou sur l'organisation : deux rétrogradations simultanées ne peuvent pas la laisser sans propriétaire.
    perform 1 from public.organizations where id = v_org for update;
    if not exists (select 1 from public.memberships where org_id = v_org and role = 'owner' and user_id <> old.user_id) then
      raise exception 'L''organisation doit conserver au moins un propriétaire' using errcode = 'P0001';
    end if;
  end if;
  perform app.log(v_org, 'membership.' || lower(tg_op), 'user', coalesce(new.user_id, old.user_id),
    jsonb_build_object('role', coalesce(new.role, old.role)));
  return coalesce(new, old);
end $$;
create trigger guard_membership before insert or update or delete on public.memberships
  for each row execute function app.guard_membership();

create function public.accept_invitation(p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare inv public.invitations; v_slug text;
begin
  select * into inv from public.invitations where token_hash = p_token_hash and accepted_at is null and expires_at > now() for update;
  if inv.id is null or auth.uid() is null
     or inv.email <> (select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    raise exception 'Invitation invalide ou expirée' using errcode = 'P0001';
  end if;
  insert into public.memberships(org_id, user_id, role) values (inv.org_id, auth.uid(), inv.role) on conflict do nothing;
  update public.invitations set accepted_at = now() where id = inv.id;
  select slug into v_slug from public.organizations where id = inv.org_id;
  return v_slug;
end $$;

-- ───────────── Création d'une organisation à partir d'un modèle sectoriel ─────────────
create function public.provision_organization(p_name text, p_slug text, p_template jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_form uuid;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if (select count(*) from public.memberships where user_id = auth.uid() and role = 'owner') >= 10 then
    raise exception 'Nombre maximal d''organisations atteint' using errcode = 'P0001';
  end if;
  -- Le compte de démonstration est partagé : il ne peut pas sortir du bac à sable.
  if exists (select 1 from public.memberships m join public.organizations o on o.id = m.org_id where m.user_id = auth.uid() and o.is_demo) then
    raise exception 'Le compte de démonstration ne peut pas créer d''organisation' using errcode = '42501';
  end if;
  insert into public.organizations(name, slug, sector, settings, qualification)
  values (trim(p_name), p_slug, coalesce(p_template->>'sector', 'custom'), coalesce(p_template->'settings', '{}'), coalesce(p_template->'qualification', '{}'))
  returning id into v_org;
  insert into public.memberships(org_id, user_id, role) values (v_org, auth.uid(), 'owner');

  insert into public.services(org_id, key, name, description, keywords, requires_visit, position)
  select v_org, s->>'key', s->>'name', coalesce(s->>'description', ''),
         array(select jsonb_array_elements_text(coalesce(s->'keywords', '[]'))), coalesce((s->>'requires_visit')::boolean, false), n
  from jsonb_array_elements(p_template->'services') with ordinality t(s, n);

  insert into public.forms(org_id, name, title, intro, privacy_notice, steps, is_default, published)
  values (v_org, p_template->'form'->>'name', p_template->'form'->>'title', p_template->'form'->>'intro',
          p_template->'form'->>'privacy_notice', array(select jsonb_array_elements_text(p_template->'form'->'steps')), true, true)
  returning id into v_form;
  insert into public.form_fields(org_id, form_id, key, label, type, role, step, position, required, help, unit, options, visible_if)
  select v_org, v_form, f->>'key', f->>'label', f->>'type', f->>'role', coalesce((f->>'step')::int, 0), n,
         coalesce((f->>'required')::boolean, false), coalesce(f->>'help', ''), coalesce(f->>'unit', ''),
         coalesce(f->'options', '[]'), coalesce(f->'visible_if', '[]')
  from jsonb_array_elements(p_template->'form'->'fields') with ordinality t(f, n);

  insert into public.email_templates(org_id, key, subject, body)
  select v_org, e->>'key', e->>'subject', e->>'body' from jsonb_array_elements(p_template->'templates') e;
  insert into public.workflows(org_id, key, delay_hours, repeat_hours, max_attempts)
  select v_org, w->>'key', (w->>'delay_hours')::int, coalesce((w->>'repeat_hours')::int, 72), coalesce((w->>'max_attempts')::int, 1)
  from jsonb_array_elements(p_template->'workflows') w;

  perform app.log(v_org, 'organization.created', 'organization', v_org);
  return v_org;
end $$;

-- ───────────── Références ─────────────
create function app.next_reference(p_org uuid, p_prefix text) returns text
language plpgsql security definer set search_path = '' as $$
declare v int; y int := extract(year from now() at time zone 'Europe/Paris');
begin
  insert into public.org_counters(org_id, prefix, year, value) values (p_org, p_prefix, y, 1)
  on conflict (org_id, prefix, year) do update set value = public.org_counters.value + 1 returning value into v;
  return p_prefix || '-' || y || '-' || lpad(v::text, 4, '0');
end $$;

-- ───────────── Demandes ─────────────
create function app.cancel_runs(p_reason text, p_keys text[], p_request uuid default null, p_quote uuid default null, p_appointment uuid default null, p_contact uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.workflow_runs set status = 'cancelled', stop_reason = p_reason
  where status in ('scheduled','awaiting_approval') and workflow_key = any(p_keys)
    and (p_request is null or request_id = p_request) and (p_quote is null or quote_id = p_quote)
    and (p_appointment is null or appointment_id = p_appointment) and (p_contact is null or contact_id = p_contact)
    and coalesce(p_request, p_quote, p_appointment, p_contact) is not null;
$$;

create function app.request_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.reference := app.next_reference(new.org_id, 'DEM');
  else
    if new.org_id <> old.org_id or new.reference <> old.reference then raise exception 'Champ non modifiable'; end if;
    new.updated_at := now();
    if new.status <> old.status then new.status_changed_at := now(); end if;
  end if;
  return new;
end $$;
create trigger request_before before insert or update on public.quote_requests for each row execute function app.request_before();

create function app.request_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.log(new.org_id, 'request.created', 'request', new.id, jsonb_build_object('source', new.source, 'status', new.status),
      case when new.source <> 'manual' and auth.uid() is null then 'prospect' end);
  elsif new.status <> old.status then
    perform app.log(new.org_id, 'request.status', 'request', new.id, jsonb_build_object('from', old.status, 'to', new.status));
    perform app.cancel_runs('Changement de statut', array['untreated_alert'], p_request => new.id);
    if new.status <> 'missing_info' then perform app.cancel_runs('Changement de statut', array['missing_info'], p_request => new.id); end if;
    if new.status not in ('quote_sent','awaiting_reply') then perform app.cancel_runs('Changement de statut', array['quote_followup'], p_request => new.id); end if;
  end if;
  return null;
end $$;
create trigger request_after after insert or update on public.quote_requests for each row execute function app.request_after();

-- ───────────── Devis ─────────────
create function app.quote_totals(p_quote uuid, p_discount numeric, out subtotal bigint, out net bigint, out vat bigint)
language sql stable security definer set search_path = '' as $$
  with g as (select vat_rate, sum(line_total_cents) ht from public.quote_items where quote_id = p_quote group by vat_rate),
       n as (select ht, vat_rate, round(ht * (100 - p_discount) / 100) net_ht from g)
  select coalesce(sum(ht), 0)::bigint, coalesce(sum(net_ht), 0)::bigint, coalesce(sum(round(net_ht * vat_rate / 100)), 0)::bigint from n;
$$;

create function app.quote_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if tg_op = 'INSERT' then
    new.number := app.next_reference(new.org_id, 'DEV');
    new.status := 'draft'; new.version := 1; new.created_by := auth.uid();
    new.approved_at := null; new.approved_by := null; new.sent_at := null; new.decided_at := null;
    new.subtotal_cents := 0; new.discount_cents := 0; new.vat_cents := 0; new.total_cents := 0;
    return new;
  end if;

  if new.org_id <> old.org_id or new.number <> old.number then raise exception 'Champ non modifiable'; end if;
  new.updated_at := now();
  -- Valeurs réservées à la base : jamais acceptées depuis un client.
  new.version := old.version; new.approved_at := old.approved_at; new.approved_by := old.approved_by; new.sent_at := old.sent_at;
  if new.status = old.status then new.decided_at := old.decided_at; end if;

  if new.status <> old.status then
    if not ((old.status, new.status) in (('draft','approved'),('approved','draft'),('approved','sent'),
        ('sent','accepted'),('sent','refused'),('sent','expired'),('sent','draft'),('refused','draft'),('expired','draft'))) then
      raise exception 'Transition de devis interdite : % → %', old.status, new.status using errcode = 'P0001';
    end if;
  end if;

  -- Les rattachements ne peuvent que devenir nuls (suppression d'une demande ou d'un contact).
  if old.status <> 'draft' and (
       (new.title, new.notes, new.billing_period, new.discount_percent, new.valid_until, new.kind)
         is distinct from (old.title, old.notes, old.billing_period, old.discount_percent, old.valid_until, old.kind)
       or (new.contact_id is distinct from old.contact_id and new.contact_id is not null)
       or (new.request_id is distinct from old.request_id and new.request_id is not null)) then
    raise exception 'Devis verrouillé : créez une nouvelle version pour le modifier' using errcode = 'P0001';
  end if;

  if old.status = 'draft' then
    select * into t from app.quote_totals(new.id, new.discount_percent);
    new.subtotal_cents := t.subtotal; new.discount_cents := t.subtotal - t.net; new.vat_cents := t.vat; new.total_cents := t.net + t.vat;
  else
    new.subtotal_cents := old.subtotal_cents; new.discount_cents := old.discount_cents; new.vat_cents := old.vat_cents; new.total_cents := old.total_cents;
  end if;

  if new.status <> old.status then
    if new.status = 'approved' then
      -- Validation humaine obligatoire : un processus serveur (sans utilisateur) ne peut pas valider.
      if auth.uid() is null or not app.is_admin(new.org_id) then
        raise exception 'La validation d''un devis est réservée à un responsable' using errcode = '42501';
      end if;
      if new.kind = 'estimate' then raise exception 'Une estimation doit être confirmée par une visite avant validation' using errcode = 'P0001'; end if;
      if new.total_cents <= 0 then raise exception 'Le devis ne contient aucun montant' using errcode = 'P0001'; end if;
      if new.contact_id is null then raise exception 'Le devis n''a pas de destinataire' using errcode = 'P0001'; end if;
      if new.valid_until is null or new.valid_until < current_date then raise exception 'La date de validité est absente ou dépassée' using errcode = 'P0001'; end if;
      new.approved_at := now(); new.approved_by := auth.uid();
    elsif new.status = 'sent' then
      if auth.uid() is null or not app.is_admin(new.org_id) then
        raise exception 'L''envoi d''un devis est réservé à un responsable' using errcode = '42501';
      end if;
      new.sent_at := now();
    elsif new.status in ('accepted','refused') then
      new.decided_at := now();
    elsif new.status = 'draft' then
      if old.status <> 'approved' then new.version := old.version + 1; end if;
      new.approved_at := null; new.approved_by := null; new.sent_at := null; new.decided_at := null; new.decision_note := ''; new.decision_source := null;
    end if;
  end if;
  return new;
end $$;
create trigger quote_before before insert or update on public.quotes for each row execute function app.quote_before();

create function app.quote_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_other boolean;
begin
  if tg_op = 'INSERT' then
    perform app.log(new.org_id, 'quote.created', 'quote', new.id, jsonb_build_object('number', new.number, 'request_id', new.request_id));
    if new.request_id is not null then
      update public.quote_requests set status = 'quote_to_prepare'
      where id = new.request_id and status in ('new','missing_info','qualified') and new.kind = 'quote';
    end if;
    return null;
  end if;
  if new.status = old.status then return null; end if;

  perform app.log(new.org_id, 'quote.' || new.status, 'quote', new.id,
    jsonb_build_object('from', old.status, 'version', new.version, 'total_cents', new.total_cents, 'request_id', new.request_id, 'source', new.decision_source),
    case when new.decision_source = 'link' and new.status in ('accepted','refused') then 'prospect' end);

  if new.status = 'approved' then
    insert into public.quote_versions(org_id, quote_id, version, created_by, snapshot)
    values (new.org_id, new.id, new.version, auth.uid(), jsonb_build_object(
      'quote', to_jsonb(new),
      'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.position), '[]') from public.quote_items i where i.quote_id = new.id),
      'contact', (select jsonb_build_object('name', c.name, 'email', c.email, 'company', co.name)
                  from public.contacts c left join public.companies co on co.id = c.company_id where c.id = new.contact_id)))
    on conflict (quote_id, version) do update set snapshot = excluded.snapshot, created_by = excluded.created_by, created_at = now();
  end if;

  if old.status = 'sent' then
    perform app.cancel_runs(case new.status when 'accepted' then 'Devis accepté' when 'refused' then 'Devis refusé' when 'expired' then 'Devis expiré' else 'Devis révisé' end,
      array['quote_followup'], p_quote => new.id);
  end if;

  if new.request_id is not null then
    select exists (select 1 from public.quotes where request_id = new.request_id and id <> new.id and status in ('sent','accepted')) into v_other;
    update public.quote_requests set status = case
        when new.status = 'sent' then 'quote_sent' when new.status = 'accepted' then 'accepted'
        when new.status = 'refused' then 'refused' else 'quote_to_prepare' end
    where id = new.request_id and (
      (new.status = 'sent' and status <> 'accepted') or new.status = 'accepted'
      or (new.status = 'refused' and not v_other) or (new.status = 'draft' and old.status <> 'approved' and not v_other));
  end if;
  return null;
end $$;
create trigger quote_after after insert or update on public.quotes for each row execute function app.quote_after();

-- Un devis émis ne se supprime pas.
create function app.quote_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.sent_at is not null and exists (select 1 from public.organizations where id = old.org_id) then
    raise exception 'Un devis envoyé ne peut pas être supprimé' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger quote_delete before delete on public.quotes for each row execute function app.quote_delete();

create function app.quote_item_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if tg_op = 'UPDATE' and new.quote_id <> old.quote_id then raise exception 'Champ non modifiable'; end if;
  select status into v_status from public.quotes where id = coalesce(new.quote_id, old.quote_id);
  if v_status is not null and v_status <> 'draft' then
    raise exception 'Devis verrouillé : créez une nouvelle version pour le modifier' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger quote_item_guard before insert or update or delete on public.quote_items for each row execute function app.quote_item_guard();
create function app.quote_item_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.quotes set updated_at = now() where id = coalesce(new.quote_id, old.quote_id);
  return null;
end $$;
create trigger quote_item_touch after insert or update or delete on public.quote_items for each row execute function app.quote_item_touch();

-- Enregistrement atomique d'un devis et de ses lignes. Exécuté avec les droits de l'utilisateur (RLS).
create function public.save_quote(p_org uuid, p_quote uuid, p_data jsonb, p_items jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_quote;
begin
  if v_id is null then
    insert into public.quotes(org_id, request_id, contact_id, kind, is_demo)
    values (p_org, (p_data->>'request_id')::uuid, (p_data->>'contact_id')::uuid, coalesce(p_data->>'kind', 'quote'), coalesce((p_data->>'is_demo')::boolean, false))
    returning id into v_id;
  end if;
  update public.quotes set
    title = coalesce(p_data->>'title', title), notes = coalesce(p_data->>'notes', notes),
    billing_period = coalesce(p_data->>'billing_period', billing_period),
    discount_percent = coalesce((p_data->>'discount_percent')::numeric, discount_percent),
    valid_until = coalesce((p_data->>'valid_until')::date, valid_until),
    contract_end_date = case when p_data ? 'contract_end_date' then (p_data->>'contract_end_date')::date else contract_end_date end
  where id = v_id and org_id = p_org and status = 'draft';
  if not found then raise exception 'Devis introuvable ou verrouillé' using errcode = 'P0001'; end if;
  delete from public.quote_items where quote_id = v_id;
  insert into public.quote_items(org_id, quote_id, position, description, quantity, unit, unit_price_cents, discount_percent, vat_rate)
  select p_org, v_id, n, i->>'description', (i->>'quantity')::numeric, coalesce(i->>'unit', ''), (i->>'unit_price_cents')::bigint,
         coalesce((i->>'discount_percent')::numeric, 0), (i->>'vat_rate')::numeric
  from jsonb_array_elements(p_items) with ordinality t(i, n);
  return v_id;
end $$;

-- ───────────── Rendez-vous ─────────────
create function app.appointment_before() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed' or new.starts_at is distinct from old.starts_at) then
    new.confirmed_at := now();
  end if;
  return new;
end $$;
create trigger appointment_before before insert or update on public.appointments for each row execute function app.appointment_before();

create function app.appointment_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.log(new.org_id, 'appointment.' || new.status, 'appointment', new.id, jsonb_build_object('request_id', new.request_id, 'starts_at', new.starts_at));
  elsif new.status <> old.status or new.starts_at is distinct from old.starts_at then
    perform app.log(new.org_id, 'appointment.' || new.status, 'appointment', new.id, jsonb_build_object('request_id', new.request_id, 'starts_at', new.starts_at));
    perform app.cancel_runs('Rendez-vous modifié', array['appointment_reminder','appointment_confirmation'], p_appointment => new.id);
  end if;
  if new.status in ('proposed','confirmed') and tg_op = 'INSERT' then
    update public.quote_requests set status = 'visit_to_schedule' where id = new.request_id and status in ('new','qualified');
  elsif new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    update public.quote_requests set status = 'quote_to_prepare' where id = new.request_id and status in ('new','missing_info','qualified','visit_to_schedule');
  end if;
  return null;
end $$;
create trigger appointment_after after insert or update on public.appointments for each row execute function app.appointment_after();

-- ───────────── Arrêt des relances ─────────────
create function app.contact_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.unsubscribed_at is not null and old.unsubscribed_at is null then
    perform app.cancel_runs('Désinscription du contact', array['missing_info','quote_followup','contract_renewal'], p_contact => new.id);
    perform app.log(new.org_id, 'contact.unsubscribed', 'contact', new.id);
  end if;
  return null;
end $$;
create trigger contact_after after update on public.contacts for each row execute function app.contact_after();

create function app.message_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = 'inbound' and new.request_id is not null and (tg_op = 'INSERT' or old.request_id is distinct from new.request_id) then
    perform app.cancel_runs('Réponse reçue', array['missing_info','quote_followup'], p_request => new.request_id);
  end if;
  return null;
end $$;
create trigger message_after after insert or update on public.email_messages for each row execute function app.message_after();

create function app.workflow_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.org_id <> old.org_id or new.key <> old.key) then raise exception 'Champ non modifiable'; end if;
  if new.mode = 'live' and exists (select 1 from public.organizations where id = new.org_id and is_demo) then
    raise exception 'Une organisation de démonstration ne peut envoyer aucun email réel' using errcode = 'P0001';
  end if;
  if new.enabled and (tg_op = 'INSERT' or not old.enabled or old.mode <> new.mode) then
    new.enabled_at := now(); new.activated_by := auth.uid();
    perform app.log(new.org_id, 'workflow.enabled', 'workflow', new.id, jsonb_build_object('key', new.key, 'mode', new.mode));
  elsif tg_op = 'UPDATE' and old.enabled and not new.enabled then
    new.enabled_at := null;
    update public.workflow_runs set status = 'cancelled', stop_reason = 'Automatisation désactivée' where workflow_id = new.id and status in ('scheduled','awaiting_approval');
    perform app.log(new.org_id, 'workflow.disabled', 'workflow', new.id, jsonb_build_object('key', new.key));
  end if;
  return new;
end $$;
create trigger workflow_before before insert or update on public.workflows for each row execute function app.workflow_before();

-- Réservation exclusive des exécutions dues : deux déclencheurs simultanés ne traitent jamais la même relance.
create function public.claim_workflow_runs(p_org uuid, p_limit int default 50) returns setof public.workflow_runs
language sql security definer set search_path = '' as $$
  update public.workflow_runs set status = 'processing', claimed_at = now(), tries = tries + 1
  where id in (
    select id from public.workflow_runs
    where (p_org is null or org_id = p_org) and tries < 5
      and ((status = 'scheduled' and scheduled_for <= now()) or (status = 'processing' and claimed_at < now() - interval '15 minutes'))
    order by scheduled_for limit least(p_limit, 200) for update skip locked)
  returning *;
$$;

-- ───────────── Limitation de débit ─────────────
create function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int; w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
begin
  insert into public.rate_limits(key, window_start) values (p_key, w)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1 returning hits into v;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return v <= p_limit;
end $$;

-- Origines autorisées à intégrer un formulaire (lues par le proxy pour l'en-tête CSP).
create function public.form_allowed_origins(p_key text) returns text[]
language sql stable security definer set search_path = '' as $$
  select allowed_origins from public.forms where public_key = p_key and published;
$$;

-- ───────────── Indicateurs ─────────────
create function public.dashboard_kpis(p_org uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with r as (select * from public.quote_requests where org_id = p_org and created_at >= p_from and created_at < p_to),
       q as (select * from public.quotes where org_id = p_org),
       first_sent as (
         select r.id, min(q.sent_at) - r.created_at as delay from r join q on q.request_id = r.id where q.sent_at is not null group by r.id, r.created_at)
  select jsonb_build_object(
    'requests', (select count(*) from r),
    'avg_processing_hours', (select round((extract(epoch from avg(delay)) / 3600)::numeric, 1) from first_sent),
    'processed_requests', (select count(*) from first_sent),
    'quotes_sent', (select count(*) from q where sent_at >= p_from and sent_at < p_to),
    'quotes_accepted', (select count(*) from q where sent_at >= p_from and sent_at < p_to and status = 'accepted'),
    'accepted_once_cents', (select coalesce(sum(subtotal_cents - discount_cents), 0) from q where status = 'accepted' and billing_period = 'once' and decided_at >= p_from and decided_at < p_to),
    'accepted_month_cents', (select coalesce(sum(subtotal_cents - discount_cents), 0) from q where status = 'accepted' and billing_period = 'month' and decided_at >= p_from and decided_at < p_to),
    'pending_once_cents', (select coalesce(sum(subtotal_cents - discount_cents), 0) from q where status = 'sent' and billing_period = 'once'),
    'pending_month_cents', (select coalesce(sum(subtotal_cents - discount_cents), 0) from q where status = 'sent' and billing_period = 'month'),
    'followups', (select count(*) from public.workflow_runs where org_id = p_org and status = 'sent' and workflow_key in ('missing_info','quote_followup','contract_renewal') and executed_at >= p_from and executed_at < p_to),
    'followups_simulated', (select count(*) from public.workflow_runs where org_id = p_org and status = 'simulated' and workflow_key in ('missing_info','quote_followup','contract_renewal') and executed_at >= p_from and executed_at < p_to),
    'needs_human', (select count(*) from public.quote_requests where org_id = p_org and needs_review and status not in ('accepted','refused'))
      + (select count(*) from public.email_messages where org_id = p_org and review_status = 'pending')
      + (select count(*) from public.workflow_runs where org_id = p_org and status = 'awaiting_approval'));
$$;

-- ───────────── Données personnelles ─────────────
-- Efface un contact et le contenu personnel lié. Renvoie les fichiers à supprimer du stockage.
-- Les devis acceptés sont conservés (obligation comptable) ; les autres versions sont anonymisées.
create function public.erase_contact(p_contact uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_paths text[]; v_requests uuid[]; v_threads uuid[];
begin
  select org_id into v_org from public.contacts where id = p_contact for update;
  if v_org is null or not app.is_admin(v_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(array_agg(id), '{}') into v_requests from public.quote_requests where contact_id = p_contact;
  select coalesce(array_agg(id), '{}') into v_threads from public.email_threads where contact_id = p_contact or request_id = any(v_requests);
  select coalesce(array_agg(storage_path), '{}') into v_paths from public.attachments
    where request_id = any(v_requests) or message_id in (select id from public.email_messages where thread_id = any(v_threads));

  perform app.cancel_runs('Données effacées', array['request_confirmation','missing_info','quote_followup','appointment_confirmation','appointment_reminder','contract_renewal'], p_contact => p_contact);
  delete from public.attachments where storage_path = any(v_paths);
  -- Le message reste comme empreinte vide : une nouvelle synchronisation ne pourra pas le réimporter.
  update public.email_messages set from_email = '', from_name = '', to_email = '', subject = '', body_text = '', extraction = '[]', review_status = 'dismissed'
    where thread_id = any(v_threads);
  update public.email_threads set subject = '', contact_id = null where id = any(v_threads);
  update public.quote_requests set answers = '{}', suggestions = '[]', email_norm = null, phone_norm = null, company_norm = null,
    postal_code = null, company_id = null, needs_review = false, review_reasons = '{}', missing_fields = '{}' where id = any(v_requests);
  update public.appointments set location = '', report = null where request_id = any(v_requests);
  update public.quote_versions set snapshot = snapshot - 'contact'
    where quote_id in (select id from public.quotes where contact_id = p_contact and status <> 'accepted');
  update public.contacts set name = 'Contact effacé', email = null, phone = null, company_id = null, erased_at = now(), unsubscribed_at = coalesce(unsubscribed_at, now()) where id = p_contact;
  perform app.log(v_org, 'contact.erased', 'contact', p_contact);
  return v_paths;
end $$;

-- ───────────── Enregistrement atomique d'un formulaire (droits de l'utilisateur) ─────────────
create function public.save_form(p_org uuid, p_form uuid, p_data jsonb, p_fields jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.forms set name = p_data->>'name', title = p_data->>'title', intro = p_data->>'intro', success_message = p_data->>'success_message',
    privacy_notice = p_data->>'privacy_notice', accent_color = p_data->>'accent_color', published = (p_data->>'published')::boolean,
    steps = array(select jsonb_array_elements_text(p_data->'steps')), allowed_origins = array(select jsonb_array_elements_text(p_data->'allowed_origins'))
  where id = p_form and org_id = p_org;
  if not found then raise exception 'Formulaire introuvable' using errcode = 'P0001'; end if;
  delete from public.form_fields where form_id = p_form and org_id = p_org;
  insert into public.form_fields(org_id, form_id, key, label, type, role, step, position, required, help, unit, options, visible_if)
  select p_org, p_form, f->>'key', f->>'label', f->>'type', f->>'role', (f->>'step')::int, n, (f->>'required')::boolean, f->>'help', f->>'unit', f->'options', f->'visible_if'
  from jsonb_array_elements(p_fields) with ordinality t(f, n);
end $$;
