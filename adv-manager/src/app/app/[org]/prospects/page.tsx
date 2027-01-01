import Link from "next/link";
import { Badge, Empty, Input, PageHeader, Table, Td } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/core/slots";
import { getContext } from "@/server/context";
import { must } from "@/server/supabase";

export const metadata = { title: "Prospects et entreprises" };
export default async function Contacts({ params, searchParams }: PageProps<"/app/[org]/prospects">) {
  const ctx = await getContext((await params).org);
  const q = (await searchParams).q;
  const term = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const base = () => ctx.db.from("contacts").select("*, companies(id, name), quote_requests(count), quotes(count)").eq("org_id", ctx.org.id).is("erased_at", null).order("created_at", { ascending: false }).limit(300);
  let rows;
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
    const co = must(await ctx.db.from("companies").select("id").eq("org_id", ctx.org.id).ilike("name", like).limit(100)).map((c) => c.id);
    const lists = await Promise.all([base().ilike("name", like), base().ilike("email", like), base().in("company_id", co)]);
    rows = [...new Map(lists.flatMap(must).map((c) => [c.id, c])).values()];
  } else rows = must(await base());
  return (
    <>
      <PageHeader title="Prospects et entreprises"><form className="flex gap-2" role="search"><Input name="q" defaultValue={term} placeholder="Nom, email ou entreprise" aria-label="Rechercher" className="w-60" /><Button variant="outline">Rechercher</Button></form></PageHeader>
      {rows.length ? <Table head={["Contact", "Entreprise", "Email", "Téléphone", "Demandes", "Devis", "Depuis le"]}>{rows.map((c) => <tr key={c.id} className="hover:bg-muted/50"><Td><Link className="font-medium text-primary hover:underline" href={`/app/${ctx.org.slug}/prospects/${c.id}`}>{c.name || "Nom non renseigné"}</Link> {c.unsubscribed_at ? <Badge tone="amber">Sans relance</Badge> : null}</Td><Td>{c.companies?.name ?? "—"}</Td><Td>{c.email ?? "—"}</Td><Td className="whitespace-nowrap">{c.phone ?? "—"}</Td><Td className="tabular-nums">{c.quote_requests[0]?.count ?? 0}</Td><Td className="tabular-nums">{c.quotes[0]?.count ?? 0}</Td><Td className="whitespace-nowrap">{formatDate(c.created_at)}</Td></tr>)}</Table>
        : <div className="rounded-lg border bg-card"><Empty title={term ? "Aucun prospect trouvé" : "Aucun prospect"}>Les prospects sont créés automatiquement à la réception d&apos;une demande.</Empty></div>}
    </>
  );
}
