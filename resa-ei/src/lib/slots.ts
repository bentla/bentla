// Logique pure des créneaux : aucune dépendance (ni base, ni framework) pour pouvoir la tester.

export type Range = { start: number; end: number }; // minutes depuis minuit
export type Busy = { start: number; duration: number };

/** Lundi = 0 … Dimanche = 6, à partir d'une date "YYYY-MM-DD". */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = dimanche
  return (js + 6) % 7;
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dayDiff(from: string, to: string): number {
  const f = from.split("-").map(Number);
  const t = to.split("-").map(Number);
  return Math.round((Date.UTC(t[0], t[1] - 1, t[2]) - Date.UTC(f[0], f[1] - 1, f[2])) / 86400000);
}

/** Date et heure courantes dans le fuseau de l'entreprise. */
export function nowIn(timeZone: string, at: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

export function fmtTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}h${String(m).padStart(2, "0")}`;
}

export function overlaps(slotStart: number, duration: number, b: Busy, buffer: number): boolean {
  return slotStart < b.start + b.duration + buffer && b.start < slotStart + duration + buffer;
}

export type SlotInput = {
  date: string;
  durationMin: number;
  ranges: Range[];          // plages d'ouverture de ce jour de la semaine
  busy: Busy[];             // réservations actives ce jour-là
  closed: boolean;          // jour de fermeture exceptionnelle
  stepMin: number;
  bufferMin: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  now: { date: string; minutes: number };
};

/** Liste des heures de début (en minutes) réservables pour ce jour. */
export function computeSlots(i: SlotInput): number[] {
  if (i.closed || !isValidDate(i.date)) return [];
  const ahead = dayDiff(i.now.date, i.date);
  if (ahead < 0 || ahead > i.maxAdvanceDays) return [];
  const earliest = i.now.minutes + i.minNoticeHours * 60 - ahead * 1440; // minute mini sur ce jour
  const out = new Set<number>();
  for (const r of i.ranges) {
    for (let s = r.start; s + i.durationMin <= r.end; s += i.stepMin) {
      if (s < earliest) continue;
      if (i.busy.some((b) => overlaps(s, i.durationMin, b, i.bufferMin))) continue;
      out.add(s);
    }
  }
  return [...out].sort((a, b) => a - b);
}
