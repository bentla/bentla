"use server";
import { after } from "next/server";
import { z } from "zod";
import { CLASSIFICATIONS } from "@/core/extraction";
import { run, UserError, uuid, type ActionState } from "@/server/action";
import { emitEvent } from "@/server/automation";
import { applyReview, ingestEmail } from "@/server/email/ingest";
import { sendEmail } from "@/server/email/send";
import { adminClient, check, must } from "@/server/supabase";

export async function reviewMessage(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, decision: z.enum(["approve", "dismiss"]), classification: z.enum(CLASSIFICATIONS), request_id: z.union([uuid, z.literal("")]).default("") }), "member", async (ctx, i) => {
    await applyReview(adminClient(), ctx.db, ctx.org, ctx.user.id, i.id, { decision: i.decision, classification: i.classification, requestId: i.request_id || null });
    check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "email.reviewed", p_type: "email", p_id: i.id, p_details: { decision: i.decision, classification: i.classification, request_id: i.request_id || null } }));
    after(() => emitEvent(ctx.org.id, "email.reviewed"));
    return i.decision === "dismiss" ? "Message écarté." : "Message traité.";
  });
}

/** Réception fictive, réservée à la démonstration. Suit exactement le même traitement qu'un vrai message. */
export async function simulateIncoming(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ from_name: z.string().trim().max(120), from_email: z.email("Adresse email invalide.").toLowerCase(), subject: z.string().trim().max(300), body: z.string().trim().min(5, "Écrivez un message.").max(10_000) }), "member", async (ctx, i) => {
    if (!ctx.org.is_demo) throw new UserError("Cette fonction est réservée à la démonstration.");
    const id = crypto.randomUUID();
    const r = await ingestEmail(adminClient(), ctx.org, { provider: "simulation", id, threadId: id, rfcMessageId: null, references: [], from: { email: i.from_email, name: i.from_name }, to: "demo@exemple.invalid", subject: i.subject, body: i.body, receivedAt: new Date().toISOString(), attachments: [] });
    after(() => emitEvent(ctx.org.id, "email.received"));
    return { ignored: "Message classé hors sujet : son contenu n'est pas conservé.", created: "Une demande a été créée à partir du message.", linked: "Message rattaché à la demande existante.", review: "Message à valider : consultez la liste ci-dessous.", duplicate: "Message déjà reçu." }[r.outcome];
  });
}
export async function replyToRequest(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ request_id: uuid, subject: z.string().trim().min(1, "Indiquez un objet.").max(300), body: z.string().trim().min(1, "Écrivez un message.").max(10_000) }), "member", async (ctx, i) => {
    const r = must(await ctx.db.from("quote_requests").select("id, contact_id, contacts(email)").eq("org_id", ctx.org.id).eq("id", i.request_id).maybeSingle());
    if (!r.contacts?.email) throw new UserError("Le contact n'a pas d'adresse email.");
    const res = await sendEmail(adminClient(), ctx.org, { to: r.contacts.email, subject: i.subject, body: i.body, requestId: r.id, contactId: r.contact_id });
    if (res.status === "failed") throw new UserError(`L'email n'est pas parti : ${res.error}`);
    return res.status === "simulated" ? "Envoi simulé : aucun email n'est parti." : "Email envoyé.";
  });
}
