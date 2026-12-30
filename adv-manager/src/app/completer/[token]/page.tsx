import { notFound } from "next/navigation";
import { PublicShell } from "@/components/public-shell";
import { Notice } from "@/components/ui";
import { requestFromToken } from "@/server/public";
import { loadFields } from "@/server/requests";
import { adminClient } from "@/server/supabase";
import { CompleteForm } from "./complete-form";

export const metadata = { title: "Compléter votre demande", robots: { index: false } };
export default async function Complete({ params }: PageProps<"/completer/[token]">) {
  const { token } = await params;
  const r = await requestFromToken(token);
  if (!r) notFound();
  const fields = (await loadFields(adminClient(), r.org.id, r.request.form_id)).filter((f) => r.request.missing_fields.includes(f.key)).map((f) => ({ ...f, step: 0, required: true, visible_if: [] }));
  return (
    <PublicShell org={r.org.name} demo={r.org.is_demo}>
      <h1 className="text-xl font-semibold">Compléter votre demande {r.request.reference}</h1>
      {r.request.status !== "missing_info" || !fields.length ? <Notice tone="green" className="mt-6">Votre demande est complète. Merci, nous revenons vers vous.</Notice>
        : <><p className="mt-1 mb-6 text-muted-foreground">Ces informations nous permettent de préparer un devis juste.</p><CompleteForm token={token} fields={fields} /></>}
    </PublicShell>
  );
}
