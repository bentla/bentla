import { ACTION_LABELS, STATUS_LABELS } from "@/core/labels";
import { formatShort } from "@/core/slots";
import type { RequestStatus } from "@/core/types";

export interface Log { id: number; action: string; actor_type: string; actor_id: string | null; created_at: string; details: unknown }
export function Activity({ logs, names }: { logs: Log[]; names: Map<string, string> }) {
  if (!logs.length) return <p className="text-muted-foreground">Aucune activité.</p>;
  return (
    <ol className="space-y-3">{logs.map((l) => {
      const d = l.details as { from?: string; to?: string; note?: string; number?: string };
      const who = l.actor_type === "prospect" ? "Prospect" : l.actor_type === "system" ? "Automatique" : names.get(l.actor_id ?? "") ?? "Ancien membre";
      return <li key={l.id} className="text-sm"><p>{ACTION_LABELS[l.action] ?? l.action}{l.action === "request.status" && d.to ? ` : ${STATUS_LABELS[d.to as RequestStatus]}` : d.number ? ` : ${d.number}` : ""}</p>
        {d.note ? <p className="mt-0.5 rounded bg-muted px-2 py-1 whitespace-pre-wrap">{d.note}</p> : null}<p className="text-xs text-muted-foreground">{who} · {formatShort(l.created_at)}</p></li>;
    })}</ol>
  );
}
