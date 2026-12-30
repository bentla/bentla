import { cancelInvitation, inviteMember, saveCompany, saveTemplate, saveVisits, setMemberRole } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { Activity } from "@/components/activity";
import { Card, Check, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { ROLE_LABELS } from "@/core/labels";
import { formatDate } from "@/core/slots";
import { TEMPLATE_VARIABLES, WORKFLOW_INFO, type WorkflowKey } from "@/core/workflows";
import { atLeast, getContext } from "@/server/context";
import { loadFields } from "@/server/requests";
import { must } from "@/server/supabase";
import { QualificationForm } from "./qualification-form";

export const metadata = { title: "Paramètres" };
const OTHER: Record<string, string> = { quote_sent: "Envoi du devis", visit_proposal: "Proposition de visite" };
const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const SECTIONS = [["entreprise", "Entreprise"], ["qualification", "Qualification"], ["visites", "Visites"], ["modeles", "Modèles d'emails"], ["equipe", "Équipe"], ["journal", "Journal"]];
export default async function Settings({ params }: PageProps<"/app/[org]/parametres">) {
  const ctx = await getContext((await params).org);
  const { org, db, role } = ctx, slug = org.slug, s = org.settings, admin = atLeast(role, "admin");
  const [fields, templates, members, invitations, logs] = await Promise.all([
    loadFields(db, org.id, null), db.from("email_templates").select("*").eq("org_id", org.id).order("key"), db.from("memberships").select("user_id, role, users!inner(full_name, email)").eq("org_id", org.id).order("created_at"),
    admin ? db.from("invitations").select("id, email, role, expires_at").eq("org_id", org.id).is("accepted_at", null).order("created_at") : null, db.from("activity_logs").select("*").eq("org_id", org.id).order("id", { ascending: false }).limit(50),
  ]);
  const team = must(members);
  const names = new Map(team.map((m) => [m.user_id, m.users.full_name || m.users.email]));
  return (
    <>
      <PageHeader title="Paramètres" />
      <nav aria-label="Sections" className="mb-5 flex flex-wrap gap-x-5 gap-y-2 border-b pb-3 text-sm">{SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="text-primary hover:underline">{label}</a>)}</nav>
      {admin ? null : <Notice tone="amber" className="mb-5">Seul un responsable peut modifier ces paramètres.</Notice>}
      <div className="max-w-4xl space-y-5 [&>*]:scroll-mt-6">
        <div id="entreprise"><Card title="Entreprise" description="Ces informations figurent sur les devis."><ActionForm action={saveCompany} hidden={{ org: slug }}><fieldset disabled={!admin} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom affiché"><Input name="name" defaultValue={org.name} required /></Field><Field label="Raison sociale"><Input name="legal_name" defaultValue={s.legal_name} /></Field>
          <Field label="Adresse" className="sm:col-span-2"><Input name="address" defaultValue={s.address} /></Field><Field label="Téléphone"><Input name="phone" defaultValue={s.phone} /></Field><Field label="SIRET"><Input name="siret" defaultValue={s.siret} /></Field>
          <Field label="Numéro de TVA"><Input name="vat_number" defaultValue={s.vat_number} /></Field><Field label="Validité des devis (jours)"><Input name="quote_validity_days" type="number" min={1} max={365} defaultValue={s.quote_validity_days} required /></Field>
          <Field label="Conditions en bas des devis" className="sm:col-span-2"><Textarea name="quote_terms" defaultValue={s.quote_terms} /></Field>
          <Field label="Email d'alerte" help="Reçoit les alertes de demandes non traitées."><Input name="notification_email" type="email" defaultValue={s.notification_email} /></Field><Field label="Adresse de réponse" help="Les prospects répondent à cette adresse. Connectez cette boîte pour arrêter les relances automatiquement."><Input name="reply_to" type="email" defaultValue={s.reply_to} /></Field>
          <div className="space-y-3 sm:col-span-2"><Check name="ai_enabled" label="Autoriser l'analyse par IA des emails et des textes libres" defaultChecked={s.ai_enabled} /><Submit>Enregistrer</Submit></div></fieldset></ActionForm></Card></div>
        <div id="qualification"><Card title="Qualification des demandes" description="Des règles fixes, identiques pour toutes les demandes."><QualificationForm slug={slug} fields={fields} config={org.qualification} readOnly={!admin} /></Card></div>
        <div id="visites"><Card title="Visites techniques" description="Horaires utilisés pour proposer des créneaux."><ActionForm action={saveVisits} hidden={{ org: slug }}><fieldset disabled={!admin} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4"><Field label="Début"><Input name="start" type="time" defaultValue={s.visits.start} required /></Field><Field label="Fin"><Input name="end" type="time" defaultValue={s.visits.end} required /></Field><Field label="Durée (minutes)"><Input name="duration_minutes" type="number" min={15} max={480} defaultValue={s.visits.duration_minutes} required /></Field><Field label="Préavis (heures)"><Input name="notice_hours" type="number" min={0} max={720} defaultValue={s.visits.notice_hours} required /></Field></div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{DAYS.map((d, i) => <Check key={d} name="weekdays" value={i + 1} label={d} defaultChecked={s.visits.weekdays.includes(i + 1)} />)}</div><Submit>Enregistrer</Submit></fieldset></ActionForm></Card></div>
        <div id="modeles"><Card title="Modèles d'emails" description={<>Variables disponibles : {TEMPLATE_VARIABLES.map((v) => `{{${v}}}`).join(" ")}</>}><div className="divide-y">{must(templates).map((t) => <details key={t.id} className="py-3 first:pt-0 last:pb-0"><summary className="font-medium">{WORKFLOW_INFO[t.key as WorkflowKey]?.name ?? OTHER[t.key] ?? t.key}</summary><ActionForm action={saveTemplate} hidden={{ org: slug, id: t.id }} className="mt-3"><fieldset disabled={!admin} className="space-y-3"><Field label="Objet"><Input name="subject" defaultValue={t.subject} required /></Field><Field label="Message"><Textarea name="body" className="min-h-48" defaultValue={t.body} required /></Field><Submit size="sm">Enregistrer</Submit></fieldset></ActionForm></details>)}</div></Card></div>
        <div id="equipe"><Card title="Équipe"><ul className="divide-y">{team.map((m) => <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"><div><p className="font-medium">{m.users.full_name || m.users.email}</p><p className="text-[13px] text-muted-foreground">{m.users.email}</p></div>
            {admin && !org.is_demo && m.user_id !== ctx.user.id && (role === "owner" || m.role !== "owner") ? <ActionForm action={setMemberRole} hidden={{ org: slug, user_id: m.user_id }} className="flex flex-wrap items-center gap-2"><Select name="role" aria-label={`Rôle de ${m.users.full_name || m.users.email}`} className="w-44" defaultValue={m.role}>{Object.entries(ROLE_LABELS).filter(([k]) => k !== "owner" || role === "owner").map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="remove">Retirer de l&apos;équipe</option></Select><Submit size="sm" variant="outline">Appliquer</Submit></ActionForm> : <span className="text-muted-foreground">{ROLE_LABELS[m.role]}</span>}</li>)}
            {(invitations?.data ?? []).map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{i.email}</p><p className="text-[13px] text-muted-foreground">Invitation en attente · {ROLE_LABELS[i.role]} · expire le {formatDate(i.expires_at)}</p></div><ActionForm action={cancelInvitation} hidden={{ org: slug, id: i.id }}><Submit size="sm" variant="ghost">Annuler</Submit></ActionForm></li>)}</ul>
          {admin && !org.is_demo ? <ActionForm action={inviteMember} hidden={{ org: slug }} resetOnSuccess className="mt-4 border-t pt-4"><div className="flex flex-wrap items-end gap-3"><Field label="Inviter par email" className="min-w-56 flex-1"><Input name="email" type="email" required /></Field><Field label="Rôle"><Select name="role" defaultValue="member"><option value="admin">Responsable</option><option value="member">Membre</option><option value="viewer">Lecture seule</option></Select></Field><Submit>Inviter</Submit></div></ActionForm> : null}</Card></div>
        <div id="journal"><Card title="Journal" description="50 dernières opérations."><div className="max-h-96 overflow-y-auto" tabIndex={0} role="region" aria-label="Journal des opérations"><Activity logs={must(logs)} names={names} /></div></Card></div>
      </div>
    </>
  );
}
