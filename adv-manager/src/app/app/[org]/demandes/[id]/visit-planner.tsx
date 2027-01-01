import { proposeVisit, scheduleVisit } from "@/actions/appointments";
import { ActionForm, Submit } from "@/components/action-form";
import { Checkbox, Field, Input, Notice } from "@/components/ui";
import { formatDateTime } from "@/core/slots";
import { freeSlots } from "@/server/calendar";
import { getContext } from "@/server/context";
import { adminClient } from "@/server/supabase";

export async function VisitPlanner({ org, requestId, hasEmail }: { org: string; requestId: string; hasEmail: boolean }) {
  const ctx = await getContext(org);
  const { slots, warning } = await freeSlots(adminClient(), ctx.org);
  // Un choix varié sur plusieurs jours plutôt que dix créneaux le même matin.
  const perDay = new Map<string, number>();
  const shown = slots.filter((s) => { const d = s.start.slice(0, 10), n = perDay.get(d) ?? 0; perDay.set(d, n + 1); return n % 2 === 0; }).slice(0, 14);
  return (
    <div className="space-y-2">
      {warning ? <Notice tone="amber">{warning}</Notice> : null}
      {hasEmail ? <details><summary className="font-medium text-primary">Proposer des créneaux au prospect</summary>
        <ActionForm action={proposeVisit} hidden={{ org, request_id: requestId }} className="mt-3">
          <fieldset className="max-h-64 space-y-1 overflow-y-auto"><legend className="sr-only">Créneaux libres</legend>{shown.length ? shown.map((s) => <label key={s.start} className="flex min-h-8 items-center gap-2"><Checkbox name="slot" value={s.start} />{formatDateTime(s.start)}</label>) : <p className="text-muted-foreground">Aucun créneau libre sur 3 semaines. Vérifiez vos horaires de visite dans les paramètres.</p>}</fieldset>
          <Submit size="sm" className="mt-3" disabled={!shown.length}>Envoyer les créneaux</Submit>
        </ActionForm></details> : null}
      <details><summary className="font-medium text-primary">Planifier directement</summary>
        <ActionForm action={scheduleVisit} hidden={{ org, request_id: requestId }} className="mt-3 space-y-3"><div className="grid grid-cols-2 gap-2"><Field label="Date"><Input type="date" name="date" required /></Field><Field label="Heure"><Input type="time" name="time" required step={900} /></Field></div><Submit size="sm">Confirmer la visite</Submit></ActionForm></details>
    </div>
  );
}
