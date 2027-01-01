import { notFound } from "next/navigation";
import { bookVisit } from "@/actions/public";
import { ActionForm, Submit } from "@/components/action-form";
import { PublicShell } from "@/components/public-shell";
import { Notice } from "@/components/ui";
import { formatDateTime } from "@/core/slots";
import { visitFromToken } from "@/server/public";

export const metadata = { title: "Visite technique", robots: { index: false } };
export default async function Visit({ params }: PageProps<"/rdv/[token]">) {
  const { token } = await params;
  const v = await visitFromToken(token);
  if (!v) notFound();
  const { appointment: a, org } = v;
  const now = new Date().toISOString();
  const slots = (a.proposed_slots as { start: string }[]).filter((s) => s.start > now);
  // Cal.com renvoie cette référence dans son webhook : la réservation retrouve la bonne visite.
  let other: string | null = null;
  if (org.settings.calcom_url && !org.is_demo) { const u = new URL(org.settings.calcom_url); u.searchParams.set("metadata[appointment]", a.id); other = u.href; }
  return (
    <PublicShell org={org.name} demo={org.is_demo}>
      <h1 className="text-xl font-semibold">Visite technique</h1>
      <p className="mt-1 mb-6 text-muted-foreground">Demande {v.reference}{a.location ? ` · ${a.location}` : ""}</p>
      {a.status === "confirmed" ? <><Notice tone="green">Visite confirmée : {formatDateTime(a.starts_at!)}.</Notice><p className="mt-4"><a className="text-primary underline" href={`/api/public/visits/${token}/ics`}>Ajouter à mon agenda</a></p></>
        : a.status === "cancelled" ? <Notice tone="neutral">Cette visite a été annulée.</Notice>
        : a.status === "done" ? <Notice tone="neutral">Cette visite a déjà eu lieu.</Notice>
        : !slots.length ? <Notice tone="amber">Les créneaux proposés sont passés. Contactez l&apos;entreprise pour en recevoir de nouveaux.</Notice>
        : <ActionForm action={bookVisit} hidden={{ token }} className="space-y-5">
            <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-3 font-medium">Choisissez un créneau</legend>
              {slots.map((s) => <label key={s.start} className="flex min-h-11 items-center gap-3 rounded-md border px-4 py-3 has-checked:border-primary has-checked:bg-blue-50"><input type="radio" name="slot" value={s.start} required className="accent-primary" /><span className="first-letter:uppercase">{formatDateTime(s.start)}</span></label>)}
            </fieldset>
            <Submit size="lg">Confirmer ce créneau</Submit>
          </ActionForm>}
      {a.status === "proposed" && other ? <p className="mt-6 text-sm">Aucun créneau ne convient ? <a className="text-primary underline" href={other}>Voir d&apos;autres disponibilités</a></p> : null}
    </PublicShell>
  );
}
