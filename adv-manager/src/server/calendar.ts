import "server-only";
import { availableSlots, type Slot } from "@/core/slots";
import type { Org } from "./context";
import { accessToken, api, type OAuthProvider } from "./integrations/oauth";
import { check, must, type Db, type Row } from "./supabase";

export interface CalendarEvent { title: string; description: string; location: string; start: string; end: string }
interface Calendar {
  busy(token: string, from: string, to: string): Promise<Slot[]>;
  create(token: string, e: CalendarEvent): Promise<string>;
  cancel(token: string, id: string): Promise<void>;
}
const GCAL = "https://www.googleapis.com/calendar/v3";
const GRAPH = "https://graph.microsoft.com/v1.0/me";

export const CALENDARS: Record<OAuthProvider, Calendar> = {
  google: {
    async busy(token, timeMin, timeMax) {
      const r = await api<{ calendars: { primary: { busy: Slot[]; errors?: unknown[] } } }>(token, `${GCAL}/freeBusy`, { method: "POST", body: JSON.stringify({ timeMin, timeMax, items: [{ id: "primary" }] }) });
      if (r.calendars.primary.errors) throw new Error("Agenda Google illisible");
      return r.calendars.primary.busy;
    },
    async create(token, e) {
      return (await api<{ id: string }>(token, `${GCAL}/calendars/primary/events?sendUpdates=none`, { method: "POST", body: JSON.stringify({ summary: e.title, description: e.description, location: e.location, start: { dateTime: e.start }, end: { dateTime: e.end } }) })).id;
    },
    async cancel(token, id) { await api(token, `${GCAL}/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=none`, { method: "DELETE" }); },
  },
  microsoft: {
    async busy(token, from, to) {
      const out: Slot[] = [];
      let url: string | undefined = `${GRAPH}/calendarView?${new URLSearchParams({ startDateTime: from, endDateTime: to, $select: "start,end,showAs", $top: "200" })}`;
      while (url) {
        const r: { value: { start: { dateTime: string }; end: { dateTime: string }; showAs: string }[]; "@odata.nextLink"?: string } = await api(token, url, { headers: { Prefer: 'outlook.timezone="UTC"' } });
        out.push(...r.value.filter((v) => v.showAs !== "free").map((v) => ({ start: v.start.dateTime.slice(0, 19) + "Z", end: v.end.dateTime.slice(0, 19) + "Z" })));
        url = r["@odata.nextLink"];
      }
      return out;
    },
    async create(token, e) {
      const at = (d: string) => ({ dateTime: new Date(d).toISOString().slice(0, 19), timeZone: "UTC" });
      return (await api<{ id: string }>(token, `${GRAPH}/events`, { method: "POST", body: JSON.stringify({ subject: e.title, body: { contentType: "text", content: e.description }, location: { displayName: e.location }, start: at(e.start), end: at(e.end) }) })).id;
    },
    async cancel(token, id) { await api(token, `${GRAPH}/events/${id}`, { method: "DELETE" }); },
  },
};

async function connection(db: Db, orgId: string) {
  return (await db.from("integration_connections").select("*").eq("org_id", orgId).in("provider", ["google", "microsoft"]).eq("status", "active").order("created_at").limit(1).maybeSingle()).data;
}

/** Créneaux libres : horaires de l'entreprise, visites déjà confirmées et agenda connecté. */
export async function freeSlots(db: Db, org: Org): Promise<{ slots: Slot[]; warning: string | null }> {
  const now = new Date();
  const until = new Date(now.getTime() + 21 * 864e5).toISOString();
  const own = must(await db.from("appointments").select("starts_at, ends_at").eq("org_id", org.id).eq("status", "confirmed").gte("ends_at", now.toISOString()).lte("starts_at", until));
  const busy: Slot[] = own.map((a) => ({ start: a.starts_at!, end: a.ends_at! }));
  let warning: string | null = null;
  const c = org.is_demo ? null : await connection(db, org.id);
  if (c) {
    try { busy.push(...(await CALENDARS[c.provider as OAuthProvider].busy(await accessToken(db, c.id, c.provider as OAuthProvider), now.toISOString(), until))); }
    catch (e) {
      console.error("Agenda externe", e instanceof Error ? e.message : e);
      warning = "L'agenda connecté n'a pas pu être lu : vérifiez vos disponibilités avant de proposer ces créneaux.";
    }
  }
  return { slots: availableSlots(org.settings.visits, busy, now), warning };
}

/** Reporte un rendez-vous confirmé ou annulé dans l'agenda connecté. Un échec est signalé sans bloquer le rendez-vous. */
export async function syncAppointment(db: Db, org: Org, appointmentId: string) {
  const a = must(await db.from("appointments").select("*, quote_requests(reference), contacts(name, phone)").eq("org_id", org.id).eq("id", appointmentId).single());
  const c = org.is_demo || a.provider === "calcom" ? null : await connection(db, org.id);
  if (!c) return;
  const provider = c.provider as OAuthProvider;
  try {
    const token = await accessToken(db, c.id, provider);
    if (a.external_id && a.provider === provider) await CALENDARS[provider].cancel(token, a.external_id).catch(() => undefined);
    let externalId: string | null = null;
    if (a.status === "confirmed") externalId = await CALENDARS[provider].create(token, {
      title: `Visite technique ${a.quote_requests?.reference ?? ""}`.trim(), location: a.location, start: a.starts_at!, end: a.ends_at!,
      description: [a.contacts?.name, a.contacts?.phone].filter(Boolean).join(" · "),
    });
    check(await db.from("appointments").update({ provider: externalId ? provider : "internal", external_id: externalId, sync_error: null }).eq("id", a.id));
  } catch (e) {
    await db.from("appointments").update({ sync_error: e instanceof Error ? e.message.slice(0, 200) : "Échec de synchronisation" }).eq("id", a.id);
  }
}

const ics = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
export function toIcs(a: Pick<Row<"appointments">, "id" | "starts_at" | "ends_at" | "location">, title: string): string {
  const d = (s: string) => new Date(s).toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ADV Manager//FR", "BEGIN:VEVENT", `UID:${a.id}@adv-manager`, `DTSTAMP:${d(new Date().toISOString())}`, `DTSTART:${d(a.starts_at!)}`, `DTEND:${d(a.ends_at!)}`, `SUMMARY:${ics(title)}`, `LOCATION:${ics(a.location)}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
