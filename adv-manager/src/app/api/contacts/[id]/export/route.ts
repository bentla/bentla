import { z } from "zod";
import { atLeast, getUser, type Role } from "@/server/context";
import { fail } from "@/server/http";
import { check } from "@/server/supabase";

/** Export des données personnelles d'un contact (droit d'accès et portabilité). */
export async function GET(_: Request, { params }: RouteContext<"/api/contacts/[id]/export">) {
  const { id } = await params;
  const u = await getUser();
  if (!u || !z.guid().safeParse(id).success) return fail(404, "Contact introuvable.");
  const { data: c } = await u.db.from("contacts").select("*, companies(name)").eq("id", id).maybeSingle();
  if (!c) return fail(404, "Contact introuvable.");
  const { data: m } = await u.db.from("memberships").select("role").eq("org_id", c.org_id).eq("user_id", u.id).maybeSingle();
  if (!m || !atLeast(m.role as Role, "admin")) return fail(403, "Réservé aux responsables.");
  const [requests, quotes, threads] = await Promise.all([
    u.db.from("quote_requests").select("reference, status, source, answers, created_at, attachments(filename, mime_type, created_at), appointments(status, starts_at, location, report)").eq("contact_id", id),
    u.db.from("quotes").select("number, status, title, total_cents, billing_period, created_at, sent_at, decided_at, quote_items(description, quantity, unit_price_cents, vat_rate)").eq("contact_id", id),
    u.db.from("email_threads").select("subject, email_messages(direction, from_email, to_email, subject, body_text, occurred_at, status)").eq("contact_id", id),
  ]);
  for (const r of [requests, quotes, threads]) check(r);
  check(await u.db.rpc("log_activity", { p_org: c.org_id, p_action: "contact.exported", p_type: "contact", p_id: id }));
  const body = { exported_at: new Date().toISOString(), contact: { name: c.name, email: c.email, phone: c.phone, company: c.companies?.name ?? null, created_at: c.created_at, unsubscribed_at: c.unsubscribed_at }, requests: requests.data, quotes: quotes.data, emails: threads.data };
  return new Response(JSON.stringify(body, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="contact-${id}.json"`, "Cache-Control": "private, no-store" } });
}
