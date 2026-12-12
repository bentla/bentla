"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkPassword, endSession, requireAdmin, startSession } from "@/lib/auth";
import { clientIp, reset, tooMany } from "@/lib/ratelimit";
import { q, run, db, ready } from "@/lib/db";
import { cancelBooking, getBookingByToken, getSettings } from "@/lib/data";
import { notifyCancel } from "@/lib/mail";
import { isValidDate } from "@/lib/slots";
import { parseHhmm } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (f: FormData, k: string, min: number, max: number, dflt: number) => {
  const n = Number(str(f, k));
  return Number.isInteger(n) && n >= min && n <= max ? n : dflt;
};

export async function login(formData: FormData) {
  const key = `login:${clientIp(await headers())}`;
  if (tooMany(key, 5, 15 * 60 * 1000)) redirect("/admin/login?erreur=trop");
  if (!checkPassword(str(formData, "password"))) redirect("/admin/login?erreur=1");
  reset(key);
  await startSession();
  redirect("/admin");
}

export async function logout() {
  await endSession();
  redirect("/admin/login");
}

export async function adminCancel(formData: FormData) {
  await requireAdmin();
  const token = str(formData, "token");
  const res = await cancelBooking(token, { force: true });
  if (res === "ok") {
    const b = await getBookingByToken(token);
    if (b && formData.get("notify") === "1") void notifyCancel(b, await getSettings());
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/reservations?ok=annule");
}

export async function saveService(formData: FormData) {
  await requireAdmin();
  const id = int(formData, "id", 1, 1e9, 0);
  const name = str(formData, "name").slice(0, 80);
  const description = str(formData, "description").slice(0, 300);
  const duration = int(formData, "duration_min", 5, 600, 0);
  const price = Math.round(Number(str(formData, "price").replace(",", ".")) * 100);
  if (!name || !duration || !Number.isFinite(price) || price < 0) redirect("/admin/services?erreur=1");
  const active = formData.get("active") ? 1 : 0;
  if (id) {
    await run("UPDATE services SET name=?, description=?, duration_min=?, price_cents=?, active=? WHERE id=?",
      [name, description, duration, price, active, id]);
  } else {
    const [m] = await q<{ m: number | null }>("SELECT MAX(position) AS m FROM services");
    await run("INSERT INTO services (name, description, duration_min, price_cents, active, position) VALUES (?,?,?,?,?,?)",
      [name, description, duration, price, active, (m?.m ?? 0) + 1]);
  }
  revalidatePath("/", "layout");
  redirect("/admin/services?ok=1");
}

export async function deleteService(formData: FormData) {
  await requireAdmin();
  const id = int(formData, "id", 1, 1e9, 0);
  const [used] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM bookings WHERE service_id = ?", [id]);
  if (Number(used.n) > 0) await run("UPDATE services SET active = 0 WHERE id = ?", [id]); // garde l'historique
  else await run("DELETE FROM services WHERE id = ?", [id]);
  revalidatePath("/", "layout");
  redirect("/admin/services?ok=1");
}

export async function saveHours(formData: FormData) {
  await requireAdmin();
  const rows: [number, number, number][] = [];
  for (let wd = 0; wd < 7; wd++) {
    for (const slot of [1, 2]) {
      const a = str(formData, `d${wd}_${slot}_start`);
      const b = str(formData, `d${wd}_${slot}_end`);
      if (!a && !b) continue;
      const s = parseHhmm(a), e = parseHhmm(b);
      if (s === null || e === null || e <= s) redirect(`/admin/horaires?erreur=${wd}`);
      rows.push([wd, s, e]);
    }
    const mine = rows.filter((r) => r[0] === wd).sort((x, y) => x[1] - y[1]);
    for (let i = 1; i < mine.length; i++) if (mine[i][1] < mine[i - 1][2]) redirect(`/admin/horaires?erreur=${wd}`);
  }
  await ready();
  await db.batch([
    { sql: "DELETE FROM opening_hours", args: [] },
    ...rows.map(([wd, s, e]) => ({ sql: "INSERT INTO opening_hours (weekday, start_min, end_min) VALUES (?,?,?)", args: [wd, s, e] })),
  ], "write");
  revalidatePath("/", "layout");
  redirect("/admin/horaires?ok=1");
}

export async function addClosure(formData: FormData) {
  await requireAdmin();
  const date = str(formData, "date");
  if (!isValidDate(date)) redirect("/admin/horaires?erreur=date");
  await run("INSERT INTO closures (date, reason) VALUES (?,?) ON CONFLICT(date) DO UPDATE SET reason = excluded.reason",
    [date, str(formData, "reason").slice(0, 80)]);
  revalidatePath("/", "layout");
  redirect("/admin/horaires?ok=1");
}

export async function removeClosure(formData: FormData) {
  await requireAdmin();
  await run("DELETE FROM closures WHERE date = ?", [str(formData, "date")]);
  revalidatePath("/", "layout");
  redirect("/admin/horaires?ok=1");
}

export async function saveSettings(formData: FormData) {
  await requireAdmin();
  const tz = str(formData, "timezone") || "Europe/Paris";
  try { new Intl.DateTimeFormat("fr-FR", { timeZone: tz }); } catch { redirect("/admin/parametres?erreur=tz"); }
  await run(
    `UPDATE settings SET business_name=?, tagline=?, description=?, phone=?, email=?, address=?, legal_name=?, siret=?,
       timezone=?, slot_step_min=?, buffer_min=?, min_notice_hours=?, max_advance_days=?, cancel_hours=? WHERE id=1`,
    [
      str(formData, "business_name").slice(0, 80) || "Mon Institut",
      str(formData, "tagline").slice(0, 140), str(formData, "description").slice(0, 400),
      str(formData, "phone").slice(0, 30), str(formData, "email").slice(0, 120), str(formData, "address").slice(0, 200),
      str(formData, "legal_name").slice(0, 100), str(formData, "siret").slice(0, 20), tz,
      int(formData, "slot_step_min", 5, 120, 30), int(formData, "buffer_min", 0, 120, 0),
      int(formData, "min_notice_hours", 0, 720, 12), int(formData, "max_advance_days", 1, 365, 60),
      int(formData, "cancel_hours", 0, 720, 24),
    ],
  );
  revalidatePath("/", "layout");
  redirect("/admin/parametres?ok=1");
}
