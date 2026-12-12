import { q, run, db, ready } from "./db";
import { randomBytes } from "node:crypto";
import {
  computeSlots, nowIn, addDays, isValidDate, weekdayOf, dayDiff,
  type Range, type Busy,
} from "./slots";

export type Settings = {
  business_name: string; tagline: string; description: string; phone: string; email: string;
  address: string; legal_name: string; siret: string; timezone: string;
  slot_step_min: number; buffer_min: number; min_notice_hours: number; max_advance_days: number; cancel_hours: number;
};
export type Service = {
  id: number; name: string; description: string; duration_min: number; price_cents: number; active: number; position: number;
};
export type Booking = {
  id: number; token: string; service_id: number; service_name: string; price_cents: number;
  date: string; start_min: number; duration_min: number; status: "confirmed" | "cancelled";
  customer_name: string; customer_email: string; customer_phone: string; note: string; created_at: string;
};
export type Hours = { id: number; weekday: number; start_min: number; end_min: number };

export async function getSettings(): Promise<Settings> {
  const [s] = await q<Settings>("SELECT * FROM settings WHERE id = 1");
  return s;
}
export async function listServices(onlyActive = true): Promise<Service[]> {
  return q<Service>(
    `SELECT * FROM services ${onlyActive ? "WHERE active = 1" : ""} ORDER BY position, id`,
  );
}
export async function getService(id: number): Promise<Service | undefined> {
  const [s] = await q<Service>("SELECT * FROM services WHERE id = ?", [id]);
  return s;
}
export async function listHours(): Promise<Hours[]> {
  return q<Hours>("SELECT * FROM opening_hours ORDER BY weekday, start_min");
}
export async function listClosures() {
  return q<{ date: string; reason: string }>("SELECT * FROM closures ORDER BY date");
}
export async function getBookingByToken(token: string): Promise<Booking | undefined> {
  const [b] = await q<Booking>("SELECT * FROM bookings WHERE token = ?", [token]);
  return b;
}

async function dayContext(date: string) {
  const [hours, closure, busy] = await Promise.all([
    q<Hours>("SELECT * FROM opening_hours WHERE weekday = ?", [weekdayOf(date)]),
    q("SELECT 1 FROM closures WHERE date = ?", [date]),
    q<{ start_min: number; duration_min: number }>(
      "SELECT start_min, duration_min FROM bookings WHERE date = ? AND status = 'confirmed'", [date],
    ),
  ]);
  return {
    ranges: hours.map((h): Range => ({ start: h.start_min, end: h.end_min })),
    closed: closure.length > 0,
    busy: busy.map((b): Busy => ({ start: b.start_min, duration: b.duration_min })),
  };
}

export async function slotsFor(service: Service, date: string, s?: Settings): Promise<number[]> {
  const st = s ?? (await getSettings());
  if (!isValidDate(date)) return [];
  const ctx = await dayContext(date);
  return computeSlots({
    date, durationMin: service.duration_min, ...ctx,
    stepMin: st.slot_step_min, bufferMin: st.buffer_min,
    minNoticeHours: st.min_notice_hours, maxAdvanceDays: st.max_advance_days,
    now: nowIn(st.timezone),
  });
}

/** Jours qui ont au moins un créneau libre, sur la fenêtre de réservation. */
export async function openDays(service: Service): Promise<string[]> {
  const st = await getSettings();
  const today = nowIn(st.timezone).date;
  const end = addDays(today, st.max_advance_days);
  const [hours, closures, bookings] = await Promise.all([
    listHours(),
    q<{ date: string }>("SELECT date FROM closures WHERE date BETWEEN ? AND ?", [today, end]),
    q<{ date: string; start_min: number; duration_min: number }>(
      "SELECT date, start_min, duration_min FROM bookings WHERE status='confirmed' AND date BETWEEN ? AND ?", [today, end],
    ),
  ]);
  const closed = new Set(closures.map((c) => c.date));
  const now = nowIn(st.timezone);
  const out: string[] = [];
  for (let i = 0; i <= st.max_advance_days; i++) {
    const date = addDays(today, i);
    const wd = weekdayOf(date);
    const ranges = hours.filter((h) => h.weekday === wd).map((h): Range => ({ start: h.start_min, end: h.end_min }));
    if (!ranges.length) continue;
    const busy = bookings.filter((b) => b.date === date).map((b): Busy => ({ start: b.start_min, duration: b.duration_min }));
    const slots = computeSlots({
      date, durationMin: service.duration_min, ranges, busy, closed: closed.has(date),
      stepMin: st.slot_step_min, bufferMin: st.buffer_min,
      minNoticeHours: st.min_notice_hours, maxAdvanceDays: st.max_advance_days, now,
    });
    if (slots.length) out.push(date);
  }
  return out;
}

export type CreateInput = {
  serviceId: number; date: string; startMin: number;
  name: string; email: string; phone: string; note: string;
};
export type CreateResult =
  | { ok: true; booking: Booking }
  | { ok: false; error: "invalid" | "unavailable" };

/** Crée la réservation dans une transaction : deux clients ne peuvent pas prendre le même créneau. */
export async function createBooking(input: CreateInput): Promise<CreateResult> {
  await ready();
  const service = await getService(input.serviceId);
  if (!service || !service.active) return { ok: false, error: "invalid" };
  const st = await getSettings();
  const token = randomBytes(18).toString("base64url");

  const tx = await db.transaction("write");
  try {
    // Recalcule les créneaux DANS la transaction : la source de vérité est la base, pas le navigateur.
    const hours = await tx.execute({ sql: "SELECT start_min, end_min FROM opening_hours WHERE weekday = ?", args: [weekdayOf(input.date)] });
    const closure = await tx.execute({ sql: "SELECT 1 FROM closures WHERE date = ?", args: [input.date] });
    const busy = await tx.execute({
      sql: "SELECT start_min, duration_min FROM bookings WHERE date = ? AND status = 'confirmed'", args: [input.date],
    });
    const slots = computeSlots({
      date: input.date, durationMin: service.duration_min,
      ranges: hours.rows.map((r) => ({ start: Number(r.start_min), end: Number(r.end_min) })),
      busy: busy.rows.map((r) => ({ start: Number(r.start_min), duration: Number(r.duration_min) })),
      closed: closure.rows.length > 0,
      stepMin: st.slot_step_min, bufferMin: st.buffer_min,
      minNoticeHours: st.min_notice_hours, maxAdvanceDays: st.max_advance_days,
      now: nowIn(st.timezone),
    });
    if (!slots.includes(input.startMin)) {
      await tx.rollback();
      return { ok: false, error: "unavailable" };
    }
    await tx.execute({
      sql: `INSERT INTO bookings (token, service_id, service_name, price_cents, date, start_min, duration_min,
              customer_name, customer_email, customer_phone, note)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      args: [token, service.id, service.name, service.price_cents, input.date, input.startMin,
        service.duration_min, input.name, input.email, input.phone, input.note],
    });
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  } finally {
    tx.close();
  }
  const booking = (await getBookingByToken(token))!;
  return { ok: true, booking };
}

export async function cancelBooking(token: string, opts: { force?: boolean } = {}): Promise<"ok" | "too_late" | "not_found"> {
  const b = await getBookingByToken(token);
  if (!b) return "not_found";
  if (b.status === "cancelled") return "ok";
  if (!opts.force) {
    const st = await getSettings();
    const now = nowIn(st.timezone);
    const minutesUntil = dayDiff(now.date, b.date) * 1440 + b.start_min - now.minutes;
    if (minutesUntil < st.cancel_hours * 60) return "too_late";
  }
  await run("UPDATE bookings SET status = 'cancelled' WHERE token = ?", [token]);
  return "ok";
}

export async function listBookings(opts: { from?: string; status?: string } = {}): Promise<Booking[]> {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (opts.from) { where.push("date >= ?"); args.push(opts.from); }
  if (opts.status) { where.push("status = ?"); args.push(opts.status); }
  return q<Booking>(
    `SELECT * FROM bookings ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY date, start_min`, args,
  );
}
