import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { eraseContact, setUnsubscribed, updateContact } from "@/actions/contacts";
import { ActionForm, Submit } from "@/components/action-form";
import { QuoteBadge, RequestBadge } from "@/components/status";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { euro } from "@/core/pricing";
import { formatDate } from "@/core/slots";
import { atLeast, getContext } from "@/server/context";

export const metadata = { title: "Prospect" };
export default async function ContactPage({ params }: PageProps<"/app/[org]/prospects/[id]">) {
  const { org: slug, id } = await params;
  const ctx = await getContext(slug);
  if (!z.guid().safeParse(id).success) notFound();
  const { data: c } = await ctx.db.from("contacts").select("*, companies(name), quote_requests(id, reference, status, created_at, services(name)), quotes(id, number, status, total_cents, billing_period)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle();
  if (!c) notFound();
  const hidden = { org: slug, id };
  const write = atLeast(ctx.role, "member") && !c.erased_at;
  return (
    <>
      <PageHeader title={c.name || c.email || "Prospect"} description={c.companies?.name} />
      {c.erased_at ? <Notice tone="neutral" className="mb-5">Les données personnelles de ce contact ont été effacées le {formatDate(c.erased_at)}.</Notice> : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <Card title="Demandes">{c.quote_requests.length ? <ul className="divide-y">{c.quote_requests.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"><Link className="text-primary hover:underline" href={`/app/${slug}/demandes/${r.id}`}>{r.reference} · {r.services?.name ?? "Prestation à préciser"}</Link><span className="flex items-center gap-3 text-[13px]">{formatDate(r.created_at)}<RequestBadge status={r.status} /></span></li>)}</ul> : <p className="text-muted-foreground">Aucune demande.</p>}</Card>
          <Card title="Devis">{c.quotes.length ? <ul className="divide-y">{c.quotes.map((q) => <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"><Link className="text-primary hover:underline" href={`/app/${slug}/devis/${q.id}`}>{q.number}</Link><span className="flex items-center gap-3 tabular-nums">{euro(q.total_cents)} TTC{q.billing_period === "month" ? " / mois" : ""}<QuoteBadge status={q.status} /></span></li>)}</ul> : <p className="text-muted-foreground">Aucun devis.</p>}</Card>
        </div>
        <div className="space-y-5">
          <Card title="Coordonnées">{write ? <ActionForm action={updateContact} hidden={hidden} className="space-y-3"><Field label="Nom"><Input name="name" defaultValue={c.name} /></Field><Field label="Email"><Input name="email" type="email" defaultValue={c.email ?? ""} /></Field><Field label="Téléphone"><Input name="phone" type="tel" defaultValue={c.phone ?? ""} /></Field><Submit variant="outline">Enregistrer</Submit></ActionForm> : <p>{c.email}<br />{c.phone}</p>}</Card>
          {write ? <Card title="Relances"><p className="mb-3 text-muted-foreground">{c.unsubscribed_at ? `Arrêtées depuis le ${formatDate(c.unsubscribed_at)}.` : "Ce contact peut recevoir des relances."}</p><ActionForm action={setUnsubscribed} hidden={{ ...hidden, value: c.unsubscribed_at ? "off" : "on" }}><Submit variant="outline" size="sm">{c.unsubscribed_at ? "Autoriser les relances" : "Arrêter les relances"}</Submit></ActionForm></Card> : null}
          {atLeast(ctx.role, "admin") && !c.erased_at ? <Card title="Données personnelles" description="Pour répondre à une demande d'accès ou d'effacement."><div className="space-y-3"><Button asChild variant="outline" size="sm"><a href={`/api/contacts/${id}/export`}>Exporter les données</a></Button><ActionForm action={eraseContact} hidden={hidden} confirm="Effacer définitivement les données personnelles, messages et fichiers de ce contact ? Les devis acceptés sont conservés pour la comptabilité."><Submit variant="destructive" size="sm">Effacer les données</Submit></ActionForm></div></Card> : null}
        </div>
      </div>
    </>
  );
}
