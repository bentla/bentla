import Link from "next/link";
import { duplicateForm } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { Badge, PageHeader, Table, Td } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { atLeast, getContext } from "@/server/context";
import { must } from "@/server/supabase";

export const metadata = { title: "Formulaires" };
export default async function Forms({ params }: PageProps<"/app/[org]/formulaires">) {
  const { org, db, role } = await getContext((await params).org);
  const forms = must(await db.from("forms").select("*, form_fields(count), quote_requests(count)").eq("org_id", org.id).order("created_at"));
  return (
    <>
      <PageHeader title="Formulaires" description="Chaque formulaire a sa propre adresse et peut être intégré à votre site." />
      <Table head={["Nom", "État", "Questions", "Demandes reçues", ""]}>{forms.map((f) => (
        <tr key={f.id}><Td><Link className="font-medium hover:underline" href={`/app/${org.slug}/formulaires/${f.id}`}>{f.name}</Link>{f.is_default ? <span className="block text-xs text-muted-foreground">Référence pour la lecture des emails</span> : null}</Td>
          <Td><Badge tone={f.published ? "green" : "neutral"}>{f.published ? "En ligne" : "Brouillon"}</Badge></Td><Td>{f.form_fields[0].count}</Td><Td>{f.quote_requests[0].count}</Td>
          <Td><div className="flex justify-end gap-2">{f.published ? <Button asChild size="sm" variant="ghost"><a href={`/f/${f.public_key}`} target="_blank" rel="noreferrer">Voir</a></Button> : null}{atLeast(role, "admin") ? <ActionForm action={duplicateForm} hidden={{ org: org.slug, id: f.id }}><Submit size="sm" variant="outline">Dupliquer</Submit></ActionForm> : null}</div></Td></tr>))}</Table>
    </>
  );
}
