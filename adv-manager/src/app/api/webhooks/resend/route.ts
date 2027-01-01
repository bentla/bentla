import { NextResponse } from "next/server";
import { Resend } from "resend";
import { env } from "@/server/env";
import { fail, readBody } from "@/server/http";
import { adminClient, check } from "@/server/supabase";

const STATUS: Record<string, string> = { "email.delivered": "delivered", "email.bounced": "bounced", "email.complained": "bounced", "email.failed": "failed" };

export async function POST(req: Request) {
  const secret = env().RESEND_WEBHOOK_SECRET, body = await readBody(req, 200_000);
  if (!secret || !body) return fail(401, "Signature invalide.");
  let event: { type: string; data: object };
  try {
    event = new Resend(env().RESEND_API_KEY ?? "re_verification").webhooks.verify({
      payload: body, webhookSecret: secret, headers: { id: req.headers.get("svix-id") ?? "", timestamp: req.headers.get("svix-timestamp") ?? "", signature: req.headers.get("svix-signature") ?? "" },
    }) as never;
  } catch { return fail(401, "Signature invalide."); }
  const status = STATUS[event.type], id = (event.data as { email_id?: string }).email_id;
  if (status && id) {
    // Un « distribué » tardif n'efface pas un rejet.
    const from = status === "delivered" ? ["sending", "sent"] : ["sending", "sent", "delivered"];
    check(await adminClient().from("email_messages").update({ status }).eq("provider", "resend").eq("provider_message_id", id).in("status", from));
  }
  return NextResponse.json({ ok: true });
}
