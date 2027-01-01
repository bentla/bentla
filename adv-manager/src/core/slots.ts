import type { OrgSettings } from "./types";

export interface Slot { start: string; end: string }
const TZ = "Europe/Paris";
const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Convertit une heure murale de Paris en instant UTC, changements d'heure compris. */
export function parisToUtc(date: string, time: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const offset = (d: Date) => {
    const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - d.getTime();
  };
  const first = new Date(guess.getTime() - offset(guess));
  return new Date(guess.getTime() - offset(first));
}

/** Créneaux libres selon les horaires de l'entreprise et les plages occupées. */
export function availableSlots(cfg: OrgSettings["visits"], busy: Slot[], now: Date, opts: { days?: number; max?: number } = {}): Slot[] {
  const earliest = now.getTime() + cfg.notice_hours * 3600_000;
  const out: Slot[] = [];
  const today = now.toLocaleDateString("en-CA", { timeZone: TZ });
  for (let i = 0; i < (opts.days ?? 21); i++) {
    const day = new Date(Date.parse(today + "T12:00:00Z") + i * 864e5);
    if (!cfg.weekdays.includes(day.getUTCDay() || 7)) continue;
    const date = day.toISOString().slice(0, 10);
    const close = parisToUtc(date, cfg.end).getTime();
    for (let t = parisToUtc(date, cfg.start).getTime(); t + cfg.duration_minutes * 60_000 <= close; t += cfg.duration_minutes * 60_000) {
      const end = t + cfg.duration_minutes * 60_000;
      if (t < earliest || busy.some((b) => Date.parse(b.start) < end && Date.parse(b.end) > t)) continue;
      out.push({ start: new Date(t).toISOString(), end: new Date(end).toISOString() });
      if (out.length >= (opts.max ?? 60)) return out;
    }
  }
  return out;
}
export const formatDateTime = (iso: string | Date) => new Date(iso).toLocaleString("fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const formatDate = (iso: string | Date) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: TZ });
export const formatShort = (iso: string | Date) => new Date(iso).toLocaleString("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
