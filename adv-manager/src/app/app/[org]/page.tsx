import Link from "next/link";
import { RequestBadge } from "@/components/status";
import { Card, Empty, PageHeader } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { STATUS_LABELS } from "@/core/labels";
import { euro } from "@/core/pricing";
import { formatDate, formatDateTime } from "@/core/slots";
import { REQUEST_STATUSES } from "@/core/types";
import { getContext } from "@/server/context";
import { must } from "@/server/supabase";

export const metadata = { title: "Tableau de bord" };
interface Kpis { requests: number; avg_processing_hours: number | null; processed_requests: number; quotes_sent: number; quotes_accepted: number; accepted_once_cents: number; accepted_month_cents: number; pending_once_cents: number; pending_month_cents: number; followups: number; followups_simulated: number; needs_human: number }

export default async function Dashboard({ params, searchParams }: PageProps<"/app/[org]">) {
  const ctx = await getContext((await params).org);
  const p = Number((await searchParams).jours);
  const days = [30, 90, 365].includes(p) ? p : 30;
  const now = new Date();
  const base = `/app/${ctx.org.slug}`;
  const [kpi, all, mails, runs, todo, visits] = await Promise.all([
    ctx.db.rpc("dashboard_kpis", { p_org: ctx.org.id, p_from: new Date(now.getTime() - days * 864e5).toISOString(), p_to: new Date(now.getTime() + 60_000).toISOString() }),
    Promise.all(REQUEST_STATUSES.map(async (s) => [s, (await ctx.db.from("quote_requests").select("id", { count: "exact", head: true }).eq("org_id", ctx.org.id).eq("status", s)).count ?? 0] as const)),
    ctx.db.from("email_messages").select("id, subject, from_email, from_name, review_reason").eq("org_id", ctx.org.id).eq("review_status", "pending").order("occurred_at").limit(5),
    ctx.db.from("workflow_runs").select("id").eq("org_id", ctx.org.id).eq("status", "awaiting_approval"),
    ctx.db.from("quote_requests").select("id, reference, status, is_urgent, needs_review, review_reasons, created_at, contacts(name), companies(name)").eq("org_id", ctx.org.id).in("status", ["new", "missing_info", "qualified", "visit_to_schedule", "quote_to_prepare"]).order("is_urgent", { ascending: false }).order("needs_review", { ascending: false }).order("created_at").limit(8),
    ctx.db.from("appointments").select("id, starts_at, location, contacts(name, companies(name))").eq("org_id", ctx.org.id).eq("status", "confirmed").gte("starts_at", now.toISOString()).order("starts_at").limit(4),
  ]);
  const k = must(kpi) as unknown as Kpis;
  const amount = (once: number, month: number) => (!once && !month ? euro(0) : [once ? euro(once) : null, month ? `${euro(month)} / mois` : null].filter(Boolean).join(" + "));
  const hours = k.avg_processing_hours;
  const tiles: [string, string, string][] = [
    ["Demandes reçues", String(k.requests), "sur la période"],
    ["Délai moyen de traitement", hours === null ? "—" : hours < 48 ? `${hours.toLocaleString("fr-FR")} h` : `${(hours / 24).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} j`, hours === null ? "aucun devis envoyé" : `de la réception au premier devis, ${k.processed_requests} demande${k.processed_requests > 1 ? "s" : ""}`],
    ["Devis envoyés", String(k.quotes_sent), "sur la période"],
    ["Taux de transformation", k.quotes_sent ? `${Math.round((k.quotes_accepted / k.quotes_sent) * 100)} %` : "—", k.quotes_sent ? `${k.quotes_accepted} accepté${k.quotes_accepted > 1 ? "s" : ""} sur ${k.quotes_sent} envoyé${k.quotes_sent > 1 ? "s" : ""}` : "aucun devis envoyé"],
    ["Devis acceptés (HT)", amount(k.accepted_once_cents, k.accepted_month_cents), "sur la période"],
    ["Devis en attente (HT)", amount(k.pending_once_cents, k.pending_month_cents), "à ce jour"],
    ["Relances envoyées", String(k.followups), k.followups_simulated ? `et ${k.followups_simulated} simulée${k.followups_simulated > 1 ? "s" : ""}` : "sur la période"],
    ["À traiter par un humain", String(k.needs_human), "demandes, emails et envois"],
  ];
  const max = Math.max(1, ...all.map(([, n]) => n));
  const pendingRuns = must(runs).length, pendingMails = must(mails), queue = must(todo);
  return (
    <>
      <PageHeader title="Tableau de bord"><div className="flex rounded-md border bg-card p-0.5" role="group" aria-label="Période">{[30, 90, 365].map((d) => <Link key={d} href={`${base}?jours=${d}`} aria-current={d === days ? "true" : undefined} className={buttonVariants({ size: "sm", variant: d === days ? "secondary" : "ghost" })}>{d === 365 ? "12 mois" : `${d} jours`}</Link>)}</div></PageHeader>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">{tiles.map(([l, v, d]) => <div key={l} className="flex flex-col bg-card p-4"><dt className="text-[13px] text-muted-foreground">{l}</dt><dd className="mt-1 text-lg leading-tight font-semibold sm:text-xl">{v}</dd><dd className="mt-1 text-xs text-muted-foreground">{d}</dd></div>)}</dl>
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="À traiter" description="Les demandes urgentes et à contrôler d'abord, puis les plus anciennes.">
          {pendingMails.length || pendingRuns ? <ul className="mb-3 space-y-2 border-b pb-3">{pendingMails.map((m) => <li key={m.id}><Link className="text-primary hover:underline" href={`${base}/communications#m-${m.id}`}>Email de {m.from_name || m.from_email} : {m.subject || "(sans objet)"}</Link><span className="block text-[13px] text-muted-foreground">{m.review_reason}</span></li>)}{pendingRuns ? <li><Link className="text-primary hover:underline" href={`${base}/automatisations`}>{pendingRuns} envoi{pendingRuns > 1 ? "s" : ""} automatique{pendingRuns > 1 ? "s" : ""} à valider</Link></li> : null}</ul> : null}
          {queue.length ? <ul className="divide-y">{queue.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"><div className="min-w-0"><Link className="font-medium hover:underline" href={`${base}/demandes/${r.id}`}>{r.companies?.name || r.contacts?.name || "Prospect non identifié"}</Link><p className="text-[13px] text-muted-foreground">{r.reference} · {formatDate(r.created_at)}{r.review_reasons[0] && (r.needs_review || r.is_urgent) ? ` · ${r.review_reasons[0]}` : ""}</p></div><RequestBadge status={r.status} /></li>)}</ul> : <Empty title="Rien à traiter">Les nouvelles demandes apparaîtront ici.</Empty>}
        </Card>
        <div className="space-y-5">
          <Card title="Demandes par étape"><ul className="space-y-2">{all.map(([s, n]) => <li key={s}><Link href={`${base}/demandes?vue=tableau&statut=${s}`} className="group grid grid-cols-[150px_1fr_28px] items-center gap-3 text-[13px]"><span className="group-hover:underline">{STATUS_LABELS[s]}</span><span className="h-2 rounded-sm bg-muted" aria-hidden><span className="block h-2 rounded-sm bg-primary" style={{ width: `${(n / max) * 100}%` }} /></span><span className="text-right tabular-nums">{n}</span></Link></li>)}</ul></Card>
          <Card title="Prochaines visites">{must(visits).length ? <ul className="space-y-3">{must(visits).map((v) => <li key={v.id}><Link className="text-primary hover:underline" href={`${base}/rendez-vous/${v.id}`}>{formatDateTime(v.starts_at!)}</Link><p className="text-[13px] text-muted-foreground">{v.contacts?.companies?.name ?? v.contacts?.name}{v.location ? ` · ${v.location}` : ""}</p></li>)}</ul> : <p className="text-muted-foreground">Aucune visite confirmée.</p>}</Card>
        </div>
      </div>
    </>
  );
}
