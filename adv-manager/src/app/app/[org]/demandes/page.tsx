import Link from "next/link";
import { RequestBadge } from "@/components/status";
import { Badge, Empty, Input, PageHeader, Select, Table, Td } from "@/components/ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { SOURCE_LABELS, STATUS_LABELS } from "@/core/labels";
import { formatDate } from "@/core/slots";
import { REQUEST_STATUSES, type RequestStatus } from "@/core/types";
import { atLeast, getContext } from "@/server/context";
import { must } from "@/server/supabase";
import { Kanban } from "./kanban";

export const metadata = { title: "Demandes de devis" };
const LIMIT = 300;
export default async function Requests({ params, searchParams }: PageProps<"/app/[org]/demandes">) {
  const ctx = await getContext((await params).org);
  const raw = await searchParams;
  const q = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const table = q.vue === "tableau";
  const base = `/app/${ctx.org.slug}/demandes`;

  let sel = ctx.db.from("quote_requests").select("*, contacts(name, email), companies(name), services(name), users!quote_requests_assigned_to_fkey(full_name, email)", { count: "exact" }).eq("org_id", ctx.org.id);
  if (q.statut && (REQUEST_STATUSES as readonly string[]).includes(q.statut)) sel = sel.eq("status", q.statut);
  if (q.prestation) sel = sel.eq("service_id", q.prestation);
  if (q.source) sel = sel.eq("source", q.source);
  if (q.alerte === "urgent") sel = sel.eq("is_urgent", true);
  if (q.alerte === "controle") sel = sel.eq("needs_review", true).not("status", "in", "(accepted,refused)");
  if (q.moi) sel = sel.eq("assigned_to", ctx.user.id);
  const term = q.q?.trim().slice(0, 80);
  if (term) {
    // Recherche par contact, entreprise ou référence, sans injecter la saisie dans une syntaxe de filtre.
    const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
    const [byName, byMail, co, ref] = await Promise.all([
      ctx.db.from("contacts").select("id").eq("org_id", ctx.org.id).ilike("name", like).limit(100), ctx.db.from("contacts").select("id").eq("org_id", ctx.org.id).ilike("email", like).limit(100),
      ctx.db.from("companies").select("id").eq("org_id", ctx.org.id).ilike("name", like).limit(100), ctx.db.from("quote_requests").select("id").eq("org_id", ctx.org.id).ilike("reference", like).limit(100),
    ]);
    const ids = (l: { data: { id: string }[] | null }) => (l.data ?? []).map((x) => x.id);
    const contacts = [...ids(byName), ...ids(byMail)], companies = ids(co), refs = ids(ref);
    const none = "00000000-0000-0000-0000-000000000000";
    sel = sel.or(`contact_id.in.(${[none, ...contacts]}),company_id.in.(${[none, ...companies]}),id.in.(${[none, ...refs]})`);
  }
  const [res, services] = await Promise.all([sel.order("created_at", { ascending: false }).limit(LIMIT), ctx.db.from("services").select("id, name").eq("org_id", ctx.org.id).order("position")]);
  const rows = must(res);
  const link = (vue: string) => `${base}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(q).filter(([, v]) => v)), vue })}`;
  const filtered = Boolean(term || q.statut || q.prestation || q.source || q.alerte || q.moi);

  return (
    <>
      <PageHeader title="Demandes de devis" description={`${res.count ?? 0} demande${(res.count ?? 0) > 1 ? "s" : ""}${filtered ? " pour ces critères" : ""}`}>
        <div className="flex rounded-md border bg-card p-0.5" role="group" aria-label="Affichage">
          {[["kanban", "Kanban"], ["tableau", "Tableau"]].map(([v, l]) => <Link key={v} href={link(v)} aria-current={(v === "tableau") === table ? "true" : undefined} className={buttonVariants({ size: "sm", variant: (v === "tableau") === table ? "secondary" : "ghost" })}>{l}</Link>)}
        </div>
        {atLeast(ctx.role, "member") ? <Button asChild><Link href={`${base}/nouvelle`}>Nouvelle demande</Link></Button> : null}
      </PageHeader>
      <form className="mb-5 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="vue" value={table ? "tableau" : "kanban"} />
        <Input name="q" defaultValue={q.q} placeholder="Contact, entreprise ou référence" aria-label="Rechercher" className="w-full sm:w-64" />
        <Select name="prestation" defaultValue={q.prestation} aria-label="Prestation" className="w-auto max-w-52"><option value="">Toutes les prestations</option>{must(services).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        {table ? <Select name="statut" defaultValue={q.statut} aria-label="Statut" className="w-auto"><option value="">Tous les statuts</option>{REQUEST_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</Select> : null}
        <Select name="source" defaultValue={q.source} aria-label="Origine" className="w-auto"><option value="">Toutes les origines</option>{Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select name="alerte" defaultValue={q.alerte} aria-label="Alertes" className="w-auto"><option value="">Avec ou sans alerte</option><option value="urgent">Urgentes</option><option value="controle">À contrôler</option></Select>
        <Select name="moi" defaultValue={q.moi} aria-label="Responsable" className="w-auto"><option value="">Toute l&apos;équipe</option><option value="1">Mes demandes</option></Select>
        <Button variant="outline">Filtrer</Button>
        {filtered ? <Button asChild variant="ghost"><Link href={`${base}?vue=${table ? "tableau" : "kanban"}`}>Effacer</Link></Button> : null}
      </form>
      {(res.count ?? 0) > LIMIT ? <p className="mb-3 text-[13px] text-muted-foreground">Les {LIMIT} plus récentes sont affichées. Affinez les filtres pour retrouver les autres.</p> : null}
      {!rows.length ? <div className="rounded-lg border bg-card"><Empty title={filtered ? "Aucune demande ne correspond" : "Aucune demande pour l'instant"}>{filtered ? "Modifiez ou effacez les filtres." : <>Intégrez votre <Link className="text-primary underline" href={`/app/${ctx.org.slug}/formulaires`}>formulaire</Link> sur votre site pour recevoir vos premières demandes.</>}</Empty></div>
        : table ? (
          <Table head={["Référence", "Prospect", "Prestation", "Statut", "Complétude", "Responsable", "Reçue le"]}>
            {rows.map((r) => <tr key={r.id} className="hover:bg-muted/50">
              <Td className="whitespace-nowrap"><Link className="font-medium text-primary hover:underline" href={`${base}/${r.id}`}>{r.reference}</Link></Td>
              <Td>{r.companies?.name ?? r.contacts?.name ?? "Prospect non identifié"}<span className="block text-xs text-muted-foreground">{r.companies ? r.contacts?.name : r.contacts?.email}</span></Td>
              <Td>{r.services?.name ?? "À préciser"}</Td>
              <Td><span className="flex flex-wrap gap-1"><RequestBadge status={r.status} />{r.is_urgent ? <Badge tone="red">Urgent</Badge> : null}{r.needs_review ? <Badge tone="amber">À contrôler</Badge> : null}</span></Td>
              <Td className="tabular-nums">{r.completeness} %</Td><Td>{r.users ? r.users.full_name || r.users.email : "—"}</Td><Td className="whitespace-nowrap">{formatDate(r.created_at)}</Td></tr>)}
          </Table>
        ) : (
          <Kanban org={ctx.org.slug} editable={atLeast(ctx.role, "member")} cards={rows.map((r) => ({
            id: r.id, reference: r.reference, title: r.companies?.name || r.contacts?.name || r.contacts?.email || "Prospect non identifié", service: r.services?.name ?? null, status: r.status as RequestStatus, completeness: r.completeness,
            urgent: r.is_urgent, review: r.needs_review, duplicate: r.duplicate_of !== null && r.needs_review, assignee: r.users?.full_name ?? null, date: formatDate(r.created_at),
          }))} />
        )}
    </>
  );
}
