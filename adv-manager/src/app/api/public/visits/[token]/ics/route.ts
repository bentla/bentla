import { toIcs } from "@/server/calendar";
import { fail } from "@/server/http";
import { visitFromToken } from "@/server/public";

export async function GET(_: Request, { params }: RouteContext<"/api/public/visits/[token]/ics">) {
  const v = await visitFromToken((await params).token);
  if (!v || v.appointment.status !== "confirmed") return fail(404, "Rendez-vous introuvable.");
  return new Response(toIcs(v.appointment, `Visite technique — ${v.org.name}`), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="visite.ics"' } });
}
