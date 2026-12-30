import "server-only";
import { Resend } from "resend";
import type { Org } from "../context";
import { env } from "../env";
import { check, must, type Db } from "../supabase";

export interface OutgoingEmail {
  to: string;
  subject: string;
  body: string;
  requestId?: string | null;
  quoteId?: string | null;
  contactId?: string | null;
  runId?: string | null;
  templateKey?: string | null;
  simulate?: boolean;
  unsubscribeUrl?: string;
  attachments?: { filename: string; content: Buffer }[];
}
export type SendResult = { status: "sent" | "simulated"; messageId: string } | { status: "failed"; messageId: string; error: string };

export const emailIsLive = () => Boolean(env().RESEND_API_KEY && env().EMAIL_FROM);

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function toHtml(body: string, unsubscribeUrl?: string): string {
  const linked = escape(body).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#1d4ed8">${u}</a>`).replace(/\n/g, "<br>");
  const footer = unsubscribeUrl ? `<p style="margin-top:32px;font-size:12px;color:#64748b"><a href="${escape(unsubscribeUrl)}" style="color:#64748b">Ne plus recevoir de relances</a></p>` : "";
  return `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a"><div style="max-width:600px;margin:auto">${linked}${footer}</div></body></html>`;
}

/**
 * Seul point de sortie des emails de l'application.
 * Une organisation de démonstration, un mode simulation ou l'absence de clé Resend empêchent tout envoi réel.
 */
export async function sendEmail(db: Db, org: Org, mail: OutgoingEmail): Promise<SendResult> {
  const simulated = org.is_demo || mail.simulate === true || !emailIsLive();
  const from = env().EMAIL_FROM ?? "simulation@adv-manager.invalid";
  const threadKey = mail.requestId ? `request:${mail.requestId}` : mail.quoteId ? `quote:${mail.quoteId}` : `internal:${org.id}`;
  const thread = must(await db.from("email_threads").upsert(
    { org_id: org.id, provider: "app", provider_thread_id: threadKey, request_id: mail.requestId ?? null, contact_id: mail.contactId ?? null, subject: mail.subject, last_message_at: new Date().toISOString() },
    { onConflict: "org_id,provider,provider_thread_id" }).select("id").single());

  // Une exécution relancée réutilise sa ligne : pas de second message, et la même clé d'idempotence côté Resend.
  const previous = mail.runId ? (await db.from("email_messages").select("id, status").eq("org_id", org.id).eq("workflow_run_id", mail.runId).maybeSingle()).data : null;
  if (previous && (previous.status === "sent" || previous.status === "delivered")) return { status: "sent", messageId: previous.id };
  const id = previous?.id ?? crypto.randomUUID();
  const row = {
    id, org_id: org.id, thread_id: thread.id, provider: simulated ? "simulation" : "resend", provider_message_id: `pending:${id}`,
    direction: "outbound", status: simulated ? "simulated" : "sending", from_email: from, from_name: org.name, to_email: mail.to,
    subject: mail.subject, body_text: mail.body, request_id: mail.requestId ?? null, quote_id: mail.quoteId ?? null,
    workflow_run_id: mail.runId ?? null, template_key: mail.templateKey ?? null, occurred_at: new Date().toISOString(), error: null,
  };
  check(await db.from("email_messages").upsert(row));
  if (simulated) return { status: "simulated", messageId: id };

  let error: string;
  try {
    const res = await new Resend(env().RESEND_API_KEY).emails.send({
      from, to: mail.to, subject: mail.subject, text: mail.unsubscribeUrl ? `${mail.body}\n\n—\nNe plus recevoir de relances : ${mail.unsubscribeUrl}` : mail.body,
      html: toHtml(mail.body, mail.unsubscribeUrl), replyTo: org.settings.reply_to || org.settings.notification_email || undefined,
      attachments: mail.attachments, headers: mail.unsubscribeUrl ? { "List-Unsubscribe": `<${mail.unsubscribeUrl}>` } : undefined,
    }, { idempotencyKey: mail.runId ? `run/${mail.runId}` : `msg/${id}` });
    if (res.data) {
      check(await db.from("email_messages").update({ status: "sent", provider_message_id: res.data.id }).eq("id", id));
      return { status: "sent", messageId: id };
    }
    error = res.error?.message ?? "Réponse inattendue de Resend";
  } catch (e) { error = e instanceof Error ? e.message : "Échec d'envoi"; }
  await db.from("email_messages").update({ status: "failed", error: error.slice(0, 500) }).eq("id", id);
  return { status: "failed", messageId: id, error };
}
