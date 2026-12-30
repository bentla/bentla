import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { cancelVisit } from "@/actions/appointments";
import { createQuote } from "@/actions/quotes";
import { ActionForm, Submit } from "@/components/action-form";
import { AppointmentBadge } from "@/components/status";
import { Card, Notice, PageHeader } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { visibleFields } from "@/core/form";
import { formatDateTime, type Slot } from "@/core/slots";
import type { Answers } from "@/core/types";
import { atLeast, getContext } from "@/server/context";
import { visitLink } from "@/server/links";
import { computePricing, loadFields } from "@/server/requests";
import { ReportForm, VisitFiles } from "./report-form";

export const metadata = { title: "Visite technique" };
export default async function AppointmentPage({ params }: PageProps<"/app/[org]/rendez-vous/[id]">) {
  const { org: slug, id } = await params;
  const ctx = await getContext(slug);
  if (!z.guid().safeParse(id).success) notFound();
  const { data: a } = await ctx.db.from("appointments").select("*, contacts(name, email, phone), quote_requests(*, attachments(id, filename, status))").eq("org_id", ctx.org.id).eq("id", id).maybeSingle();
  if (!a) notFound();
  const r = a.quote_requests;
  const [fields, pricing] = await Promise.all([loadFields(ctx.db, ctx.org.id, r.form_id), computePricing(ctx.db, ctx.org, r)]);
  const write = atLeast(ctx.role, "member");
  const report = a.report as { summary: string } | null;
  const measured = visibleFields(fields, r.answers as Answers).filter((f) => f.type === "number" || (f.type === "select" && f.role !== "service"));
  return (
    <>
      <PageHeader title="Visite technique" description={<span className="flex flex-wrap items-center gap-2">{a.starts_at ? formatDateTime(a.starts_at) : "Choix du créneau en attente"} <AppointmentBadge status={a.status} /></span>}>
        <Button asChild variant="outline"><Link href={`/app/${slug}/demandes/${r.id}`}>Demande {r.reference}</Link></Button>
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          {a.sync_error ? <Notice tone="amber">La visite est enregistrée, mais l&apos;agenda connecté n&apos;a pas été mis à jour ({a.sync_error}).</Notice> : null}
          {a.status === "proposed" ? <Card title="Créneaux proposés"><ul className="list-disc pl-5">{(a.proposed_slots as unknown as Slot[]).map((s) => <li key={s.start}>{formatDateTime(s.start)}</li>)}</ul><p className="mt-3"><a className="text-primary underline" href={visitLink(a.id)} target="_blank" rel="noreferrer">Voir la page du prospect</a></p></Card> : null}
          {a.status === "confirmed" || a.status === "done" ? <Card title="Compte rendu">{write ? <ReportForm org={slug} id={id} fields={measured} answers={r.answers as Answers} summary={report?.summary ?? ""} /> : <p className="whitespace-pre-wrap">{report?.summary ?? "Pas encore rédigé."}</p>}</Card> : null}
          <Card title="Photos et documents"><ul className="mb-4 space-y-1">{r.attachments.filter((f) => f.status === "ready").map((f) => <li key={f.id}><a className="text-primary hover:underline" href={`/api/files/${f.id}`}>{f.filename}</a></li>)}</ul>{write ? <VisitFiles org={slug} id={id} /> : null}</Card>
        </div>
        <div className="space-y-5">
          <Card title="Contact sur place"><p>{a.contacts?.name || "Non renseigné"}</p>{a.contacts?.phone ? <p><a className="text-primary" href={`tel:${a.contacts.phone}`}>{a.contacts.phone}</a></p> : null}{a.location ? <p className="mt-2 text-muted-foreground">{a.location}</p> : null}</Card>
          {a.status === "done" && write ? <Card title="Préparer le devis" description={pricing.ok ? "Calculé avec les valeurs relevées et votre constat." : pricing.message}>
            {pricing.ok ? <ActionForm action={createQuote} hidden={{ org: slug, request_id: r.id, mode: "calculated" }} className="mb-2"><Submit>Transformer en brouillon de devis</Submit></ActionForm> : null}
            <ActionForm action={createQuote} hidden={{ org: slug, request_id: r.id, mode: "blank" }}><Submit variant="outline">Rédiger à la main</Submit></ActionForm></Card> : null}
          {write && ["proposed", "confirmed"].includes(a.status) ? <Card title="Annuler"><ActionForm action={cancelVisit} hidden={{ org: slug, id }} confirm="Annuler cette visite ?"><Submit variant="destructive" size="sm">Annuler la visite</Submit></ActionForm></Card> : null}
        </div>
      </div>
    </>
  );
}
