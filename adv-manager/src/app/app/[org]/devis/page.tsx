import Link from "next/link";
import { QuoteBadge } from "@/components/status";
import { Badge, Empty, PageHeader, Select, Table, Td } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { QUOTE_LABELS } from "@/core/labels";
import { euro } from "@/core/pricing";
import { formatDate } from "@/core/slots";
import { getContext } from "@/server/context";
import { must } from "@/server/supabase";

export const metadata = { title: "Devis" };
export default async function Quotes({ params, searchParams }: PageProps<"/app/[org]/devis">) {
  const ctx = await getContext((await params).org);
  const { statut } = await searchParams;
  let sel = ctx.db.from("quotes").select("*, contacts(name, companies(name)), quote_requests(id, reference)").eq("org_id", ctx.org.id);
  if (typeof statut === "string" && statut in QUOTE_LABELS) sel = sel.eq("status", statut);
  const rows = must(await sel.order("created_at", { ascending: false }).limit(300));
  return (
    <>
      <PageHeader title="Devis" description="Un devis part uniquement après la validation d'un responsable.">
        <form className="flex gap-2"><Select name="statut" defaultValue={typeof statut === "string" ? statut : ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(QUOTE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Button variant="outline">Filtrer</Button></form>
      </PageHeader>
      {rows.length ? <Table head={["Numéro", "Client", "Objet", "Statut", "Montant HT", "Validité", "Demande"]}>{rows.map((q) => (
        <tr key={q.id} className="hover:bg-muted/50"><Td className="whitespace-nowrap"><Link className="font-medium text-primary hover:underline" href={`/app/${ctx.org.slug}/devis/${q.id}`}>{q.number}</Link>{q.version > 1 ? <span className="ml-1 text-xs text-muted-foreground">v{q.version}</span> : null}</Td>
          <Td>{q.contacts?.companies?.name ?? q.contacts?.name ?? "—"}</Td><Td>{q.title || "—"} {q.kind === "estimate" ? <Badge>Estimation</Badge> : null}</Td><Td><QuoteBadge status={q.status} /></Td>
          <Td className="text-right whitespace-nowrap tabular-nums">{euro(q.subtotal_cents - q.discount_cents)}{q.billing_period === "month" ? " / mois" : ""}</Td><Td className="whitespace-nowrap">{q.valid_until ? formatDate(q.valid_until) : "—"}</Td>
          <Td>{q.quote_requests ? <Link className="hover:underline" href={`/app/${ctx.org.slug}/demandes/${q.quote_requests.id}`}>{q.quote_requests.reference}</Link> : "—"}</Td></tr>))}</Table>
        : <div className="rounded-lg border bg-card"><Empty title="Aucun devis">Ouvrez une demande qualifiée pour préparer un devis.</Empty></div>}
    </>
  );
}
