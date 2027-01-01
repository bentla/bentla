"use server";
import { z } from "zod";
import { validateAnswers } from "@/core/form";
import { REQUEST_STATUSES, type Answers } from "@/core/types";
import type { SubmitResult } from "@/components/dynamic-form";
import { json, run, UserError, uuid, type ActionState } from "@/server/action";
import { analyzeDocument, aiIsLive } from "@/server/ai/analyze";
import { addSuggestions, type Suggestion } from "@/server/email/ingest";
import { download } from "@/server/files";
import { createRequest, loadFields, requalify } from "@/server/requests";
import { check, must } from "@/server/supabase";

const toForm = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const answersSchema = json(z.record(z.string().max(60), z.unknown()));

/** Saisie manuelle ou modification des réponses. Les champs obligatoires ne bloquent pas : ils deviennent « manquants ». */
export async function saveAnswers(org: string, requestId: string | null, answers: Answers): Promise<SubmitResult & { id?: string }> {
  let id = requestId ?? undefined;
  let fieldErrors: Record<string, string> | undefined;
  const res = await run(toForm({ org, answers: JSON.stringify(answers) }), z.object({ org: z.string(), answers: answersSchema }), "member", async (ctx, input) => {
    const r = requestId ? must(await ctx.db.from("quote_requests").select("form_id").eq("org_id", ctx.org.id).eq("id", uuid.parse(requestId)).maybeSingle()) : null;
    const form = r ? { id: r.form_id } : (await ctx.db.from("forms").select("id").eq("org_id", ctx.org.id).eq("is_default", true).maybeSingle()).data;
    const v = validateAnswers(await loadFields(ctx.db, ctx.org.id, form?.id ?? null), input.answers, { enforceRequired: false });
    if (Object.keys(v.errors).length) { fieldErrors = v.errors; throw new UserError("Certaines réponses sont à corriger."); }
    if (!Object.keys(v.answers).length) throw new UserError("Renseignez au moins une information.");
    if (requestId) {
      await requalify(ctx.db, ctx.org, requestId, { answers: v.answers });
      check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "request.edited", p_type: "request", p_id: requestId }));
    } else id = (await createRequest(ctx.db, ctx.org, { formId: form?.id ?? null, source: "manual", answers: v.answers, assignedTo: ctx.user.id })).request.id;
  });
  return res.error ? { ok: false, error: res.error, fields: fieldErrors } : { ok: true, id };
}

export async function setRequestStatus(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, status: z.enum(REQUEST_STATUSES) }), "member", async (ctx, { id, status }) => {
    if (["quote_sent", "awaiting_reply", "accepted"].includes(status)) {
      // Ces colonnes reflètent un devis réel : elles ne peuvent pas être atteintes par un simple déplacement.
      const wanted = status === "accepted" ? "accepted" : "sent";
      const q = await ctx.db.from("quotes").select("id").eq("org_id", ctx.org.id).eq("request_id", id).eq("status", wanted).limit(1);
      if (!must(q).length) throw new UserError(status === "accepted" ? "Enregistrez d'abord l'acceptation sur le devis." : "Envoyez d'abord un devis pour cette demande.");
    }
    must(await ctx.db.from("quote_requests").update({ status }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return "Statut mis à jour.";
  });
}
export async function assignRequest(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, user: z.union([uuid, z.literal("")]) }), "member", async (ctx, { id, user }) => {
    if (user) must(await ctx.db.from("memberships").select("user_id").eq("org_id", ctx.org.id).eq("user_id", user).maybeSingle());
    must(await ctx.db.from("quote_requests").update({ assigned_to: user || null }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return "Responsable mis à jour.";
  });
}
export async function setVisitDecision(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, decision: z.enum(["required", "waived", "auto"]) }), "member", async (ctx, { id, decision }) => {
    await requalify(ctx.db, ctx.org, id, { visit_override: decision === "auto" ? null : decision === "required" });
  });
}
export async function reviewRequest(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, what: z.enum(["duplicate", "all", "recompute"]) }), "member", async (ctx, { id, what }) => {
    if (what === "recompute") { await requalify(ctx.db, ctx.org, id); return "Qualification recalculée."; }
    if (what === "duplicate") { await requalify(ctx.db, ctx.org, id, { duplicate_dismissed: true }); return "Doublon écarté."; }
    const r = must(await ctx.db.from("quote_requests").select("status, service_id").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    if (!r.service_id) throw new UserError("Choisissez d'abord la prestation dans les réponses.");
    check(await ctx.db.from("quote_requests").update({ needs_review: false, ...(r.status === "new" ? { status: "qualified" } : {}) }).eq("org_id", ctx.org.id).eq("id", id));
    return "Demande contrôlée.";
  });
}
export async function decideSuggestion(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, field: z.string(), value: z.string(), decision: z.enum(["accept", "reject"]) }), "member", async (ctx, { id, field, value, decision }) => {
    const r = must(await ctx.db.from("quote_requests").select("answers, suggestions").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    const list = r.suggestions as unknown as Suggestion[];
    const s = list.find((x) => x.field === field && String(x.value) === value);
    if (!s) throw new UserError("Cette suggestion a déjà été traitée.");
    const rest = list.filter((x) => (decision === "accept" ? x.field !== field : x !== s));
    check(await ctx.db.from("quote_requests").update({ suggestions: rest as never }).eq("org_id", ctx.org.id).eq("id", id));
    if (decision === "accept") await requalify(ctx.db, ctx.org, id, { answers: { ...(r.answers as Answers), [field]: s.value } });
    return decision === "accept" ? "Information ajoutée à la demande." : "Suggestion écartée.";
  });
}
export async function addNote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, note: z.string().trim().min(1, "Écrivez une note.").max(2000) }), "member", async (ctx, { id, note }) => {
    must(await ctx.db.from("quote_requests").select("id").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "request.note", p_type: "request", p_id: id, p_details: { note } }));
    return "Note ajoutée.";
  });
}
export async function readDocument(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "member", async (ctx, { id }) => {
    if (!aiIsLive() || !ctx.org.settings.ai_enabled) throw new UserError("La lecture de documents nécessite une clé OpenAI.");
    const a = must(await ctx.db.from("attachments").select("*, quote_requests(form_id)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    if (!a.request_id || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(a.mime_type)) throw new UserError("Ce format ne peut pas être lu automatiquement.");
    const fields = await loadFields(ctx.db, ctx.org.id, a.quote_requests?.form_id ?? null);
    const found = await analyzeDocument({ filename: a.filename, mime: a.mime_type, data: await download(a.storage_path) }, fields);
    const n = await addSuggestions(ctx.db, ctx.org.id, a.request_id, found, "document");
    return n ? `${n} information${n > 1 ? "s" : ""} à confirmer.` : "Aucune nouvelle information trouvée.";
  });
}
