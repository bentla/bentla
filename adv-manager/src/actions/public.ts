"use server";
import { headers } from "next/headers";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validateAnswers } from "@/core/form";
import type { Answers } from "@/core/types";
import type { SubmitResult } from "@/components/dynamic-form";
import type { ActionState } from "@/server/action";
import { emitEvent } from "@/server/automation";
import { freeSlots, syncAppointment } from "@/server/calendar";
import { allowIp } from "@/server/http";
import { contactFromToken, quoteFromToken, requestFromToken, visitFromToken } from "@/server/public";
import { loadFields, requalify } from "@/server/requests";
import { adminClient } from "@/server/supabase";

const BUSY = "Trop de tentatives. Réessayez dans quelques minutes.";
const INVALID = "Ce lien n'est plus valide. Contactez l'entreprise pour en recevoir un nouveau.";
const guard = async () => allowIp(await headers(), "public-action", 30, 600);

export async function decideQuote(_: ActionState, form: FormData): Promise<ActionState> {
  if (!(await guard())) return { error: BUSY };
  const input = z.object({ token: z.string(), decision: z.enum(["accepted", "refused"]), name: z.string().trim().max(120), note: z.string().trim().max(1000).default(""), agree: z.string().optional() }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Saisie invalide." };
  const { token, decision, name, note, agree } = input.data;
  if (decision === "accepted" && (name.length < 2 || !agree)) return { error: "Indiquez votre nom et confirmez votre accord." };
  const q = await quoteFromToken(token);
  if (!q) return { error: INVALID };
  if (q.quote.status !== "sent" || q.expired) return { error: "Ce devis n'attend plus de réponse." };
  const { data, error } = await adminClient().from("quotes").update({ status: decision, decision_source: "link", decision_note: [name && `Par ${name}`, note].filter(Boolean).join(" — ") })
    .eq("id", q.quote.id).eq("version", q.quote.version).eq("status", "sent").select("id").maybeSingle();
  if (error || !data) return { error: "Ce devis vient d'être modifié. Rechargez la page." };
  revalidatePath(`/devis/${token}`);
  return { ok: true };
}

export async function bookVisit(_: ActionState, form: FormData): Promise<ActionState> {
  if (!(await guard())) return { error: BUSY };
  const token = String(form.get("token")), start = String(form.get("slot") ?? "");
  const v = await visitFromToken(token);
  if (!v) return { error: INVALID };
  if (v.appointment.status !== "proposed") return { error: "Cette visite est déjà planifiée." };
  const slot = (v.appointment.proposed_slots as { start: string; end: string }[]).find((s) => s.start === start);
  if (!slot) return { error: "Choisissez un créneau." };
  const db = adminClient();
  const { slots } = await freeSlots(db, v.org);
  const taken = !slots.some((s) => s.start === slot.start) && Date.parse(slot.start) > Date.now() + v.org.settings.visits.notice_hours * 3600_000;
  if (taken || Date.parse(slot.start) <= Date.now()) return { error: "Ce créneau n'est plus disponible. Choisissez-en un autre." };
  const { data, error } = await db.from("appointments").update({ status: "confirmed", starts_at: slot.start, ends_at: slot.end }).eq("id", v.appointment.id).eq("status", "proposed").select("id").maybeSingle();
  if (error || !data) return { error: "Ce créneau n'est plus disponible. Choisissez-en un autre." };
  after(async () => { await syncAppointment(db, v.org, v.appointment.id); await emitEvent(v.org.id, "appointment.confirmed"); });
  revalidatePath(`/rdv/${token}`);
  return { ok: true };
}

export async function completeRequest(token: string, answers: Answers): Promise<SubmitResult> {
  if (!(await guard())) return { ok: false, error: BUSY };
  const r = await requestFromToken(token);
  if (!r) return { ok: false, error: INVALID };
  if (r.request.status !== "missing_info") return { ok: false, error: "Cette demande est déjà complète." };
  const db = adminClient();
  const fields = await loadFields(db, r.org.id, r.request.form_id);
  // Seuls les champs demandés sont modifiables : le lien ne permet pas de réécrire la demande.
  const allowed = fields.filter((f) => r.request.missing_fields.includes(f.key));
  const v = validateAnswers(allowed.map((f) => ({ ...f, visible_if: [] })), z.record(z.string(), z.unknown()).parse(answers), { enforceRequired: false });
  if (Object.keys(v.errors).length) return { ok: false, error: "Certaines réponses sont à corriger.", fields: v.errors };
  if (!Object.keys(v.answers).length) return { ok: false, error: "Renseignez au moins une information." };
  await requalify(db, r.org, r.request.id, { answers: { ...(r.request.answers as Answers), ...v.answers } });
  await db.from("activity_logs").insert({ org_id: r.org.id, actor_type: "prospect", action: "request.completed", entity_type: "request", entity_id: r.request.id, details: { fields: Object.keys(v.answers) } });
  return { ok: true };
}

export async function unsubscribe(_: ActionState, form: FormData): Promise<ActionState> {
  if (!(await guard())) return { error: BUSY };
  const c = await contactFromToken(String(form.get("token")));
  if (!c) return { error: INVALID };
  const { error } = await adminClient().from("contacts").update({ unsubscribed_at: c.unsubscribed_at ?? new Date().toISOString() }).eq("id", c.id);
  return error ? { error: "Réessayez dans un instant." } : { ok: true, message: "C'est noté. Vous ne recevrez plus de relances." };
}
