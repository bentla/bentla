import { after, NextResponse } from "next/server";
import { z } from "zod";
import { emitEvent } from "@/server/automation";
import { hmacHex, safeEqual } from "@/server/crypto";
import { fail, parseJson, readBody } from "@/server/http";
import { readSecret } from "@/server/integrations/oauth";
import { adminClient, check } from "@/server/supabase";

const schema = z.object({
  triggerEvent: z.string(),
  payload: z.object({
    uid: z.string().min(1).max(200), rescheduleUid: z.string().nullish(), startTime: z.iso.datetime({ offset: true }), endTime: z.iso.datetime({ offset: true }), location: z.string().nullish(),
    attendees: z.array(z.object({ email: z.string() })).default([]), metadata: z.record(z.string(), z.unknown()).nullish(),
  }),
});

export async function POST(req: Request, { params }: RouteContext<"/api/webhooks/calcom/[org]">) {
  const { org } = await params;
  const body = await readBody(req, 200_000);
  if (!z.guid().safeParse(org).success || !body) return fail(400, "Requête invalide.");
  const db = adminClient();
  const { data: c } = await db.from("integration_connections").select("id, organizations(is_demo)").eq("org_id", org).eq("provider", "calcom").maybeSingle();
  if (!c || c.organizations.is_demo) return fail(401, "Signature invalide.");
  const { secret } = await readSecret<{ secret: string }>(db, c.id);
  if (!safeEqual(req.headers.get("x-cal-signature-256") ?? "", hmacHex(secret, body))) return fail(401, "Signature invalide.");
  const parsed = schema.safeParse(parseJson(body));
  if (!parsed.success) return NextResponse.json({ ok: true, ignored: true }); // événement de test ou non géré
  const { triggerEvent: event, payload: p } = parsed.data;
  const booked = { status: "confirmed", starts_at: p.startTime, ends_at: p.endTime, provider: "calcom", external_id: p.uid, sync_error: null };
  const find = async (uid: string) => (await db.from("appointments").select("id").eq("org_id", org).eq("provider", "calcom").eq("external_id", uid).maybeSingle()).data;

  if (event === "BOOKING_CANCELLED") {
    check(await db.from("appointments").update({ status: "cancelled" }).eq("org_id", org).eq("provider", "calcom").eq("external_id", p.uid).in("status", ["proposed", "confirmed"]));
  } else if (event === "BOOKING_CREATED" || event === "BOOKING_RESCHEDULED") {
    if (await find(p.uid)) return NextResponse.json({ ok: true, duplicate: true });
    // Visite déplacée, puis lien de réservation nominatif, puis demande ouverte du contact.
    const linked = z.guid().safeParse(p.metadata?.appointment).data;
    let id = p.rescheduleUid ? (await find(p.rescheduleUid))?.id : undefined;
    if (!id && linked) id = (await db.from("appointments").select("id").eq("org_id", org).eq("id", linked).eq("status", "proposed").maybeSingle()).data?.id;
    let error;
    if (id) ({ error } = await db.from("appointments").update(booked).eq("org_id", org).eq("id", id).in("status", ["proposed", "confirmed"]));
    else {
      const emails = p.attendees.map((a) => a.email.toLowerCase());
      const contact = emails.length ? (await db.from("contacts").select("id").eq("org_id", org).in("email", emails).limit(1).maybeSingle()).data : null;
      const open = contact ? (await db.from("quote_requests").select("id, assigned_to").eq("org_id", org).eq("contact_id", contact.id).not("status", "in", "(accepted,refused)").limit(2)).data ?? [] : [];
      // Aucune demande, ou plusieurs : rien n'est rattaché au hasard.
      if (open.length !== 1) return NextResponse.json({ ok: true, unmatched: true });
      ({ error } = await db.from("appointments").insert({ org_id: org, request_id: open[0].id, contact_id: contact!.id, assigned_to: open[0].assigned_to, location: "", ...booked }));
    }
    if (error?.code === "23P01") return fail(409, "Ce créneau chevauche une visite confirmée.");
    if (error && error.code !== "23505") throw new Error(error.message);
    after(() => emitEvent(org, "appointment.confirmed"));
  }
  return NextResponse.json({ ok: true });
}
