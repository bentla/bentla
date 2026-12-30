"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { json, run, UserError, uuid, type ActionState } from "@/server/action";
import { deliverQuote, draftQuote } from "@/server/quotes";
import { check, must } from "@/server/supabase";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.");
const line = z.object({
  description: z.string().trim().min(1, "Chaque ligne doit avoir une désignation.").max(1000), quantity: z.number().positive("La quantité doit être supérieure à 0.").max(1e8), unit: z.string().trim().max(40),
  unit_price_cents: z.number().int().nonnegative("Le prix ne peut pas être négatif.").max(1e11), discount_percent: z.number().min(0).max(100), vat_rate: z.number().min(0).max(100),
});

/** `calculated` applique les règles tarifaires ; `blank` ouvre un devis à remplir à la main. */
export async function createQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ request_id: uuid, mode: z.enum(["calculated", "blank"]) }), "member", async (ctx, input) => {
    const id = await draftQuote(ctx.db, ctx.org, input.request_id, input.mode);
    redirect(`/app/${ctx.org.slug}/devis/${id}`);
  });
}

export async function saveQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, title: z.string().trim().max(200), notes: z.string().trim().max(5000), billing_period: z.enum(["once", "month"]), discount_percent: z.coerce.number().min(0).max(100), valid_until: isoDate, items: json(z.array(line).max(100)) }), "member", async (ctx, { id, items, ...data }) => {
    check(await ctx.db.rpc("save_quote", { p_org: ctx.org.id, p_quote: id, p_data: data, p_items: items }));
    return "Devis enregistré.";
  });
}
export async function confirmEstimate(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "member", async (ctx, { id }) => {
    const q = must(await ctx.db.from("quotes").select("quote_requests(requires_visit, appointments(status))").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    const r = q.quote_requests;
    if (r?.requires_visit && !r.appointments.some((a) => a.status === "done")) throw new UserError("Enregistrez d'abord le compte rendu de visite, ou indiquez sur la demande que la visite n'est pas nécessaire.");
    must(await ctx.db.from("quotes").update({ kind: "quote" }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "draft").select("id").maybeSingle());
    return "L'estimation est devenue un devis.";
  });
}
export async function approveQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    must(await ctx.db.from("quotes").update({ status: "approved" }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "draft").select("id").maybeSingle());
    return "Devis validé. Vous pouvez l'envoyer.";
  });
}
export async function reviseQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "member", async (ctx, { id }) => {
    must(await ctx.db.from("quotes").update({ status: "draft" }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return "Le devis est de nouveau modifiable.";
  });
}

export async function sendQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    const q = must(await ctx.db.from("quotes").select("contacts(email)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    if (!q.contacts?.email) throw new UserError("Le contact n'a pas d'adresse email.");
    must(await ctx.db.from("quotes").update({ status: "sent" }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "approved").select("id").maybeSingle());
    return deliverQuote(ctx.db, ctx.org, id);
  });
}
export async function resendQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    must(await ctx.db.from("quotes").select("id").eq("org_id", ctx.org.id).eq("id", id).eq("status", "sent").maybeSingle());
    return deliverQuote(ctx.db, ctx.org, id);
  });
}
export async function recordDecision(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, decision: z.enum(["accepted", "refused", "expired"]), note: z.string().trim().max(1000).default("") }), "member", async (ctx, { id, decision, note }) => {
    must(await ctx.db.from("quotes").update({ status: decision, decision_source: "manual", decision_note: note }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "sent").select("id").maybeSingle());
    return "Réponse enregistrée.";
  });
}
export async function setContractEnd(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, contract_end_date: z.union([isoDate, z.literal("")]) }), "member", async (ctx, { id, contract_end_date }) => {
    must(await ctx.db.from("quotes").update({ contract_end_date: contract_end_date || null }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "accepted").select("id").maybeSingle());
    return "Échéance enregistrée.";
  });
}
export async function deleteQuote(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    must(await ctx.db.from("quotes").delete().eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    redirect(`/app/${ctx.org.slug}/devis`);
  });
}
