import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deleteAttachment } from "@/actions/appointments";
import { createQuote } from "@/actions/quotes";
import { addNote, assignRequest, decideSuggestion, readDocument, reviewRequest, setRequestStatus, setVisitDecision } from "@/actions/requests";
import { ActionForm, Submit } from "@/components/action-form";
import { Activity } from "@/components/activity";
import { AppointmentBadge, MessageBadge, QuoteBadge, RequestBadge } from "@/components/status";
import { Badge, Card, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { displayValue, visibleFields } from "@/core/form";
import { SOURCE_LABELS, STATUS_LABELS } from "@/core/labels";
import { euro } from "@/core/pricing";
import { formatDateTime, formatShort } from "@/core/slots";
import { REQUEST_STATUSES, type Answers } from "@/core/types";
import { aiIsLive } from "@/server/ai/analyze";
import { atLeast, getContext } from "@/server/context";
import type { Suggestion } from "@/server/email/ingest";
import { computePricing, loadFields } from "@/server/requests";
import { must } from "@/server/supabase";
import { AnswersEditor } from "../answers-editor";
import { VisitPlanner } from "./visit-planner";

export const metadata = { title: "Demande" };
export default async function RequestPage({ params }: PageProps<"/app/[org]/demandes/[id]">) {
  const { org: slug, id } = await params;
  const ctx = await getContext(slug);
  if (!z.guid().safeParse(id).success) notFound();
  const { data: r } = await ctx.db.from("quote_requests").select("*, contacts(id, name, email, phone, unsubscribed_at), companies(name), services(name), quotes(id, number, status, kind, total_cents, billing_period, created_at), appointments(id, status, starts_at, created_at), attachments(id, filename, mime_type, status), email_messages(id, subject, direction, status, occurred_at)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle();
  if (!r) notFound();
  const [fields, logs, members, dup, pricing] = await Promise.all([
    loadFields(ctx.db, ctx.org.id, r.form_id),
    ctx.db.from("activity_logs").select("*").eq("org_id", ctx.org.id).or(`entity_id.eq.${id},details->>request_id.eq.${id}`).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50),
    ctx.db.from("memberships").select("role, users(id, full_name, email)").eq("org_id", ctx.org.id),
    r.duplicate_of ? ctx.db.from("quote_requests").select("id, reference").eq("org_id", ctx.org.id).eq("id", r.duplicate_of).maybeSingle() : null,
    computePricing(ctx.db, ctx.org, r),
  ]);
  const people = must(members).map((m) => ({ id: m.users.id, name: m.users.full_name || m.users.email, role: m.role }));
  const answers = r.answers as Answers;
  const visible = visibleFields(fields, answers).filter((f) => f.type !== "files");
  const write = atLeast(ctx.role, "member");
  const hidden = { org: slug, id };
  const suggestions = r.suggestions as unknown as Suggestion[];
  const alerts = r.review_reasons.filter((x) => !/^(Urgence|Visite) : |^Doublon/.test(x));
  const activeVisit = r.appointments.find((a) => ["proposed", "confirmed"].includes(a.status));
  const visitDone = r.appointments.some((a) => a.status === "done");
  const files = r.attachments.filter((a) => a.status === "ready");
  const by = <T extends object>(k: keyof T) => (a: T, b: T) => String(b[k]).localeCompare(String(a[k]));

  return (
    <>
      <PageHeader title={r.companies?.name || r.contacts?.name || r.contacts?.email || "Prospect non identifié"} description={<span className="flex flex-wrap items-center gap-2">{r.reference} · {SOURCE_LABELS[r.source]} · {formatShort(r.created_at)} <RequestBadge status={r.status} />{r.is_urgent ? <Badge tone="red">Urgent</Badge> : null}</span>}>
        {write ? <ActionForm key={r.status} action={setRequestStatus} hidden={hidden} className="flex flex-wrap items-center gap-2" quiet><Select name="status" defaultValue={r.status} aria-label="Statut" className="w-auto">{REQUEST_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</Select><Submit variant="outline">Changer</Submit></ActionForm> : null}
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {r.needs_review ? (
            <Notice tone="amber"><p className="font-medium">Cette demande est à contrôler</p>
              <ul className="mt-1 list-disc pl-5">{alerts.map((x) => <li key={x}>{x}</li>)}{dup?.data ? <li>Doublon possible de <Link className="underline" href={`/app/${slug}/demandes/${dup.data.id}`}>{dup.data.reference}</Link></li> : null}</ul>
              {write ? <div className="mt-3 flex flex-wrap gap-2">{dup?.data ? <ActionForm action={reviewRequest} hidden={{ ...hidden, what: "duplicate" }}><Submit size="sm" variant="outline">Ce n&apos;est pas un doublon</Submit></ActionForm> : null}<ActionForm action={reviewRequest} hidden={{ ...hidden, what: "all" }}><Submit size="sm" variant="outline">J&apos;ai contrôlé, continuer</Submit></ActionForm></div> : null}
            </Notice>) : null}
          {suggestions.length ? (
            <Card title="Informations repérées, à confirmer" description="Ces valeurs viennent d'un texte ou d'un document. Elles ne sont utilisées qu'après votre accord.">
              <ul className="divide-y">{suggestions.map((s) => { const f = fields.find((x) => x.key === s.field); return f ? (
                <li key={s.field + String(s.value)} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0"><p><span className="text-muted-foreground">{f.label} :</span> <span className="font-medium">{displayValue(f, s.value)}</span></p><p className="text-[13px] text-muted-foreground">{{ email: "Email", description: "Texte libre", document: "Document" }[s.source]} : « {s.evidence} »</p></div>
                  {write ? <div className="flex gap-2">{(["accept", "reject"] as const).map((d) => <ActionForm key={d} quiet action={decideSuggestion} hidden={{ ...hidden, field: s.field, value: String(s.value), decision: d }}><Submit size="sm" variant={d === "accept" ? "default" : "outline"}>{d === "accept" ? "Confirmer" : "Écarter"}</Submit></ActionForm>)}</div> : null}
                </li>) : null; })}</ul>
            </Card>) : null}
          <Card title="Besoin exprimé" description={`Informations indispensables complètes à ${r.completeness} %`}>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{visible.map((f) => { const miss = r.missing_fields.includes(f.key); return (
              <div key={f.key} className={f.type === "textarea" ? "sm:col-span-2" : ""}><dt className="text-[13px] text-muted-foreground">{f.label}</dt><dd className="break-words whitespace-pre-wrap">{miss ? <Badge tone="amber">Information manquante</Badge> : displayValue(f, answers[f.key])}</dd></div>); })}</dl>
            {write ? <details className="mt-5 border-t pt-4"><summary className="font-medium text-primary">Modifier les réponses</summary><div className="mt-4"><AnswersEditor org={slug} requestId={id} fields={fields} initial={answers} /></div></details> : null}
          </Card>
          {files.length ? (
            <Card title="Photos et documents"><ul className="divide-y">{files.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"><a className="text-primary hover:underline" href={`/api/files/${a.id}`}>{a.filename}</a>
                <div className="flex gap-2">{write && aiIsLive() && /pdf|jpeg|png|webp/.test(a.mime_type) ? <ActionForm action={readDocument} hidden={{ org: slug, id: a.id }}><Submit size="sm" variant="outline" pendingLabel="Lecture…">Lire le document</Submit></ActionForm> : null}
                  {atLeast(ctx.role, "admin") ? <ActionForm action={deleteAttachment} confirm={`Supprimer ${a.filename} ?`} hidden={{ org: slug, id: a.id }}><Submit size="sm" variant="ghost">Supprimer</Submit></ActionForm> : null}</div></li>))}</ul></Card>) : null}
          <Card title="Devis" description={pricing.ok ? `Calcul possible avec la règle « ${pricing.rule.name} »${pricing.rule.is_demo ? " (tarif fictif)" : ""}.` : pricing.message}>
            {r.quotes.length ? <ul className="mb-4 divide-y">{r.quotes.sort(by("created_at")).map((q) => <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0"><Link className="font-medium text-primary hover:underline" href={`/app/${slug}/devis/${q.id}`}>{q.number}{q.kind === "estimate" ? " (estimation)" : ""}</Link><span className="flex items-center gap-3 tabular-nums">{euro(q.total_cents)} TTC{q.billing_period === "month" ? " / mois" : ""}<QuoteBadge status={q.status} /></span></li>)}</ul> : null}
            {pricing.ok ? <details className="mb-4"><summary className="text-[13px] text-muted-foreground">Détail du calcul</summary><ul className="mt-2 list-disc pl-5 text-[13px]">{pricing.explanation.map((x) => <li key={x}>{x}</li>)}</ul></details> : null}
            {write ? <div className="flex flex-wrap items-start gap-2">
              {pricing.ok ? <ActionForm action={createQuote} hidden={{ org: slug, request_id: id, mode: "calculated" }}><Submit>{r.requires_visit && !visitDone ? "Préparer une estimation" : "Préparer le devis"}</Submit></ActionForm> : null}
              <ActionForm action={createQuote} hidden={{ org: slug, request_id: id, mode: "blank" }}><Submit variant="outline">Rédiger un devis à la main</Submit></ActionForm></div> : null}
          </Card>
          <Card title="Échanges" action={<Button asChild variant="outline" size="sm"><Link href={`/app/${slug}/communications?demande=${id}`}>Tout voir</Link></Button>}>
            {r.email_messages.length ? <ul className="divide-y">{r.email_messages.sort(by("occurred_at")).slice(0, 6).map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"><Link className="min-w-0 truncate hover:underline" href={`/app/${slug}/communications?demande=${id}#m-${m.id}`}>{m.direction === "inbound" ? "Reçu : " : "Envoyé : "}{m.subject || "(sans objet)"}</Link><span className="flex items-center gap-2 text-xs text-muted-foreground">{formatShort(m.occurred_at)} <MessageBadge status={m.status} /></span></li>)}</ul> : <p className="text-muted-foreground">Aucun email pour cette demande.</p>}
          </Card>
        </div>
        <div className="space-y-5">
          <Card title="Prospect">
            {r.contacts ? <><p className="font-medium"><Link className="hover:underline" href={`/app/${slug}/prospects/${r.contacts.id}`}>{r.contacts.name || "Nom non renseigné"}</Link></p>{r.companies ? <p>{r.companies.name}</p> : null}{r.contacts.email ? <p><a className="break-all text-primary hover:underline" href={`mailto:${r.contacts.email}`}>{r.contacts.email}</a></p> : null}{r.contacts.phone ? <p><a className="text-primary hover:underline" href={`tel:${r.contacts.phone}`}>{r.contacts.phone}</a></p> : null}{r.contacts.unsubscribed_at ? <Badge tone="amber" className="mt-2">Ne souhaite plus de relances</Badge> : null}</> : <p className="text-muted-foreground">Aucun email ni téléphone. Complétez les réponses pour créer le contact.</p>}
          </Card>
          <Card title="Qualification">
            <dl className="space-y-2">{([["Prestation", r.services?.name ?? "À préciser"], ["Zone", r.in_service_area === null ? "Non évaluée" : r.in_service_area ? "Dans la zone d'intervention" : "Hors zone d'intervention"], ["Urgence", r.review_reasons.find((x) => x.startsWith("Urgence"))?.slice(10) ?? "Aucune"], ["Visite", r.requires_visit ? (r.review_reasons.find((x) => x.startsWith("Visite"))?.slice(9) ?? "Nécessaire, décision manuelle") : "Pas nécessaire"]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
            {write ? <ActionForm key={String(r.assigned_to)} action={assignRequest} hidden={hidden} className="mt-4 border-t pt-4" quiet><label className="block space-y-1.5"><span className="text-[13px] font-medium">Responsable</span><span className="flex gap-2"><Select name="user" defaultValue={r.assigned_to ?? ""}><option value="">Non attribuée</option>{people.filter((p) => p.role !== "viewer").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select><Submit variant="outline">Attribuer</Submit></span></label></ActionForm> : null}
          </Card>
          <Card title="Visite technique">
            {r.appointments.length ? <ul className="mb-3 space-y-2">{r.appointments.sort(by("created_at")).map((a) => <li key={a.id} className="flex items-center justify-between gap-2"><Link className="text-primary hover:underline" href={`/app/${slug}/rendez-vous/${a.id}`}>{a.starts_at ? formatDateTime(a.starts_at) : "Choix du créneau en attente"}</Link><AppointmentBadge status={a.status} /></li>)}</ul> : null}
            {write && !activeVisit && !["accepted", "refused"].includes(r.status) ? <>
              {r.requires_visit || visitDone ? null : <p className="mb-3 text-muted-foreground">Aucune visite n&apos;est nécessaire d&apos;après vos règles.</p>}
              <VisitPlanner org={slug} requestId={id} hasEmail={Boolean(r.contacts?.email)} />
              <ActionForm action={setVisitDecision} hidden={{ ...hidden, decision: r.visit_override !== null ? "auto" : r.requires_visit ? "waived" : "required" }} className="mt-3 border-t pt-3"><Submit size="sm" variant="ghost">{r.visit_override !== null ? "Revenir à la règle automatique" : r.requires_visit ? "Se passer de visite" : "Exiger une visite"}</Submit></ActionForm></> : null}
          </Card>
          <Card title="Historique">
            {write ? <ActionForm action={addNote} hidden={hidden} resetOnSuccess quiet className="mb-4"><Textarea name="note" aria-label="Note" placeholder="Ajouter une note interne" required maxLength={2000} className="min-h-16" /><Submit size="sm" variant="outline" className="mt-2">Ajouter</Submit></ActionForm> : null}
            <Activity logs={must(logs)} names={new Map(people.map((p) => [p.id, p.name]))} />
          </Card>
        </div>
      </div>
    </>
  );
}
