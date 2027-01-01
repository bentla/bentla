import Link from "next/link";
import { AppointmentBadge } from "@/components/status";
import { Badge, Empty, PageHeader, Table, Td } from "@/components/ui";
import { formatDateTime } from "@/core/slots";
import { getContext } from "@/server/context";
import { must } from "@/server/supabase";

export const metadata = { title: "Rendez-vous" };
export default async function Appointments({ params }: PageProps<"/app/[org]/rendez-vous">) {
  const ctx = await getContext((await params).org);
  const rows = must(await ctx.db.from("appointments").select("*, contacts(name, companies(name)), quote_requests(id, reference)").eq("org_id", ctx.org.id).order("starts_at", { ascending: false, nullsFirst: true }).limit(300));
  // eslint-disable-next-line react-hooks/purity -- rendu serveur, une seule évaluation par requête
  const now = Date.now();
  const upcoming = rows.filter((a) => a.status === "proposed" || (a.status === "confirmed" && Date.parse(a.ends_at!) >= now)).reverse();
  const past = rows.filter((a) => !upcoming.includes(a));
  const table = (list: typeof rows) => <Table head={["Date", "Prospect", "Lieu", "Statut", "Demande"]}>{list.map((a) => <tr key={a.id}><Td><Link className="font-medium text-primary hover:underline" href={`/app/${ctx.org.slug}/rendez-vous/${a.id}`}>{a.starts_at ? formatDateTime(a.starts_at) : "Choix du créneau en attente"}</Link></Td><Td>{a.contacts?.companies?.name ?? a.contacts?.name ?? "—"}</Td><Td>{a.location || "—"}</Td><Td><span className="flex gap-1"><AppointmentBadge status={a.status} />{a.status === "confirmed" && Date.parse(a.ends_at!) < now ? <Badge tone="amber">Compte rendu à rédiger</Badge> : null}</span></Td><Td><Link className="hover:underline" href={`/app/${ctx.org.slug}/demandes/${a.quote_requests.id}`}>{a.quote_requests.reference}</Link></Td></tr>)}</Table>;
  return (
    <>
      <PageHeader title="Rendez-vous" description="Les visites se planifient depuis la fiche d'une demande." />
      <h2 className="mb-2 font-semibold">À venir</h2>{upcoming.length ? table(upcoming) : <div className="rounded-lg border bg-card"><Empty title="Aucune visite à venir" /></div>}
      {past.length ? <><h2 className="mt-8 mb-2 font-semibold">Passées ou annulées</h2>{table(past)}</> : null}
    </>
  );
}
