import { notFound } from "next/navigation";
import { unsubscribe } from "@/actions/public";
import { ActionForm, Submit } from "@/components/action-form";
import { PublicShell } from "@/components/public-shell";
import { contactFromToken } from "@/server/public";

export const metadata = { title: "Relances", robots: { index: false } };
export default async function Unsubscribe({ params }: PageProps<"/desinscription/[token]">) {
  const { token } = await params;
  const c = await contactFromToken(token);
  if (!c) notFound();
  return (
    <PublicShell org={c.organizations.name}>
      <h1 className="text-xl font-semibold">Ne plus recevoir de relances</h1>
      {c.unsubscribed_at ? <p className="mt-2">Vous ne recevez plus de relances de cette entreprise.</p>
        : <ActionForm action={unsubscribe} hidden={{ token }} className="mt-2"><p className="mb-4 text-muted-foreground">Vous recevrez toujours les confirmations de rendez-vous et les devis que vous demandez.</p><Submit>Arrêter les relances</Submit></ActionForm>}
    </PublicShell>
  );
}
