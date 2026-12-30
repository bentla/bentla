import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { atLeast, getContext } from "@/server/context";
import { env } from "@/server/env";
import { loadFields } from "@/server/requests";
import { FormBuilder } from "./builder";

export const metadata = { title: "Formulaire" };
export default async function EditForm({ params }: PageProps<"/app/[org]/formulaires/[id]">) {
  const { org: slug, id } = await params;
  const { org, db, role } = await getContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: form }, fields, services] = await Promise.all([db.from("forms").select("*").eq("org_id", org.id).eq("id", id).maybeSingle(), loadFields(db, org.id, id), db.from("services").select("key, name").eq("org_id", org.id).eq("active", true).order("position")]);
  if (!form) notFound();
  return (
    <>
      <PageHeader title={form.name} description={<Link className="underline" href={`/app/${slug}/formulaires`}>Tous les formulaires</Link>}>{form.published ? <Button asChild variant="outline"><a href={`/f/${form.public_key}`} target="_blank" rel="noreferrer">Voir le formulaire en ligne</a></Button> : null}</PageHeader>
      {atLeast(role, "admin") ? null : <Notice tone="amber" className="mb-5">Seul un responsable peut modifier ce formulaire.</Notice>}
      <FormBuilder slug={slug} appUrl={env().APP_URL} form={form} initial={fields} services={services.data ?? []} readOnly={!atLeast(role, "admin")} />
    </>
  );
}
