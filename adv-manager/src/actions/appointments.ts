"use server";
import { after } from "next/server";
import { z } from "zod";
import { validateAnswers } from "@/core/form";
import { parisToUtc, type Slot } from "@/core/slots";
import type { Answers } from "@/core/types";
import { renderTemplate } from "@/core/workflows";
import { json, run, UserError, uuid, type ActionState } from "@/server/action";
import { emitEvent } from "@/server/automation";
import { syncAppointment } from "@/server/calendar";
import type { Context } from "@/server/context";
import { sendEmail } from "@/server/email/send";
import { cleanName, MAX_BYTES, MIME_TYPES, newPath, objectExists, removeFiles, signedUpload } from "@/server/files";
import { visitLink } from "@/server/links";
import { loadFields, requalify } from "@/server/requests";
import { adminClient, check, must } from "@/server/supabase";

async function request(ctx: Context, id: string) {
  const r = must(await ctx.db.from("quote_requests").select("*, contacts(name, email)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
  const fields = await loadFields(ctx.db, ctx.org.id, r.form_id);
  const a = r.answers as Answers;
  const value = (role: string) => { const f = fields.find((x) => x.role === role); return f ? String(a[f.key] ?? "") : ""; };
  return { r, fields, location: [value("address"), value("postal_code")].filter(Boolean).join(", ") };
}
const open = async (ctx: Context, requestId: string) => {
  const { data } = await ctx.db.from("appointments").select("id").eq("org_id", ctx.org.id).eq("request_id", requestId).in("status", ["proposed", "confirmed"]).limit(1);
  if (data?.length) throw new UserError("Une visite est déjà proposée ou confirmée pour cette demande.");
};

export async function proposeVisit(_: ActionState, form: FormData): Promise<ActionState> {
  const slots = form.getAll("slot").map(String);
  form.delete("slot");
  return run(form, z.object({ request_id: uuid }), "member", async (ctx, { request_id }) => {
    const starts = z.array(z.iso.datetime()).min(1, "Choisissez au moins un créneau.").max(10, "Proposez 10 créneaux au maximum.").parse(slots);
    if (starts.some((s) => Date.parse(s) < Date.now())) throw new UserError("Un des créneaux est déjà passé.");
    const { r, location } = await request(ctx, request_id);
    if (!r.contacts?.email) throw new UserError("Le contact n'a pas d'adresse email. Planifiez la visite directement.");
    await open(ctx, request_id);
    const ms = ctx.org.settings.visits.duration_minutes * 60_000;
    const proposed: Slot[] = starts.sort().map((s) => ({ start: s, end: new Date(Date.parse(s) + ms).toISOString() }));
    const a = must(await ctx.db.from("appointments").insert({ org_id: ctx.org.id, request_id, contact_id: r.contact_id, assigned_to: r.assigned_to, proposed_slots: proposed as never, location }).select("id").maybeSingle());
    const tpl = must(await ctx.db.from("email_templates").select("subject, body").eq("org_id", ctx.org.id).eq("key", "visit_proposal").maybeSingle());
    const vars = { contact: r.contacts.name, entreprise: ctx.org.name, reference: r.reference, lien: visitLink(a.id), signature: ctx.org.settings.legal_name || ctx.org.name };
    const res = await sendEmail(adminClient(), ctx.org, { to: r.contacts.email, subject: renderTemplate(tpl.subject, vars).text, body: renderTemplate(tpl.body, vars).text, requestId: r.id, contactId: r.contact_id, templateKey: "visit_proposal" });
    if (res.status === "failed") throw new UserError(`Les créneaux sont enregistrés mais l'email n'est pas parti : ${res.error}`);
    return res.status === "simulated" ? "Créneaux proposés. L'email est simulé, consultez-le dans Communications." : "Créneaux envoyés au prospect.";
  });
}
export async function scheduleVisit(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ request_id: uuid, date: z.iso.date("Date invalide."), time: z.string().regex(/^\d{2}:\d{2}$/, "Heure invalide.") }), "member", async (ctx, i) => {
    const { r, location } = await request(ctx, i.request_id);
    await open(ctx, i.request_id);
    const start = parisToUtc(i.date, i.time);
    if (start.getTime() < Date.now()) throw new UserError("Cette date est déjà passée.");
    const a = must(await ctx.db.from("appointments").insert({ org_id: ctx.org.id, request_id: r.id, contact_id: r.contact_id, assigned_to: r.assigned_to, status: "confirmed", starts_at: start.toISOString(), ends_at: new Date(start.getTime() + ctx.org.settings.visits.duration_minutes * 60_000).toISOString(), location }).select("id").maybeSingle());
    after(async () => { await syncAppointment(adminClient(), ctx.org, a.id); await emitEvent(ctx.org.id, "appointment.confirmed"); });
    return "Visite planifiée.";
  });
}
export async function cancelVisit(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "member", async (ctx, { id }) => {
    must(await ctx.db.from("appointments").update({ status: "cancelled" }).eq("org_id", ctx.org.id).eq("id", id).in("status", ["proposed", "confirmed"]).select("id").maybeSingle());
    after(() => syncAppointment(adminClient(), ctx.org, id));
    return "Visite annulée. Prévenez le prospect si besoin : aucun email n'est envoyé automatiquement.";
  });
}
/** Compte rendu : les valeurs relevées sur place remplacent celles déclarées par le prospect. */
export async function completeVisit(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, summary: z.string().trim().min(3, "Rédigez un compte rendu.").max(5000), answers: json(z.record(z.string(), z.unknown())) }), "member", async (ctx, i) => {
    const a = must(await ctx.db.from("appointments").select("request_id, status").eq("org_id", ctx.org.id).eq("id", i.id).maybeSingle());
    if (a.status !== "confirmed" && a.status !== "done") throw new UserError("Seule une visite confirmée peut recevoir un compte rendu.");
    const { r, fields } = await request(ctx, a.request_id);
    const v = validateAnswers(fields, { ...(r.answers as object), ...i.answers }, { enforceRequired: false });
    if (Object.keys(v.errors).length) throw new UserError(`${fields.find((f) => f.key in v.errors)?.label} : ${Object.values(v.errors)[0]}`);
    check(await ctx.db.from("appointments").update({ status: "done", report: { summary: i.summary, answers: i.answers, completed_at: new Date().toISOString() } as never }).eq("id", i.id));
    await requalify(ctx.db, ctx.org, r.id, { answers: v.answers });
    return "Compte rendu enregistré. Vous pouvez préparer le devis.";
  });
}

export async function startUpload(org: string, appointmentId: string, file: { name: string; mime: string; size: number }): Promise<{ id?: string; url?: string; error?: string }> {
  const f = new FormData(); f.set("org", org);
  let out: { id: string; url: string } | undefined;
  const res = await run(f, z.object({}), "member", async (ctx) => {
    const v = z.object({ name: z.string().min(1), mime: z.string().refine((m) => m in MIME_TYPES, "Format de fichier refusé."), size: z.number().int().positive().max(MAX_BYTES, "10 Mo maximum par fichier.") }).parse(file);
    const a = must(await ctx.db.from("appointments").select("id, request_id").eq("org_id", ctx.org.id).eq("id", uuid.parse(appointmentId)).maybeSingle());
    const path = newPath(ctx.org.id, v.mime), id = crypto.randomUUID();
    check(await adminClient().from("attachments").insert({ id, org_id: ctx.org.id, request_id: a.request_id, appointment_id: a.id, storage_path: path, filename: cleanName(v.name), mime_type: v.mime, size_bytes: v.size }));
    out = { id, url: await signedUpload(path) };
  });
  return out ?? { error: res.error };
}
export async function finishUpload(org: string, id: string): Promise<{ error?: string }> {
  const f = new FormData(); f.set("org", org); f.set("id", id);
  return run(f, z.object({ id: uuid }), "member", async (ctx, i) => {
    const a = must(await ctx.db.from("attachments").select("id, storage_path").eq("org_id", ctx.org.id).eq("id", i.id).maybeSingle());
    if (!(await objectExists(a.storage_path))) throw new UserError("Le fichier n'a pas été reçu.");
    check(await adminClient().from("attachments").update({ status: "ready" }).eq("id", a.id));
  });
}
export async function deleteAttachment(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    const a = must(await ctx.db.from("attachments").select("id, storage_path").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    await removeFiles([a.storage_path]);
    check(await adminClient().from("attachments").delete().eq("id", a.id));
    return "Fichier supprimé.";
  });
}
