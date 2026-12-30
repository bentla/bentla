import { Card, PageHeader } from "@/components/ui";
import { getContext } from "@/server/context";
import { loadFields } from "@/server/requests";
import { AnswersEditor } from "../answers-editor";

export const metadata = { title: "Nouvelle demande" };
export default async function NewRequest({ params }: PageProps<"/app/[org]/demandes/nouvelle">) {
  const ctx = await getContext((await params).org);
  return <><PageHeader title="Nouvelle demande" description="Saisissez ce que vous savez. Les informations absentes seront signalées comme manquantes." /><Card className="max-w-3xl"><AnswersEditor org={ctx.org.slug} fields={await loadFields(ctx.db, ctx.org.id, null)} /></Card></>;
}
