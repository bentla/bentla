"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { conditionSchema, FIELD_ROLES, FIELD_TYPES, optionSchema, qualificationSchema, settingsSchema, type FieldDef } from "@/core/types";
import { frequencySchema, discountsSchema } from "@/core/pricing";
import { TEMPLATE_VARIABLES } from "@/core/workflows";
import { checkbox, decimal, euros, json, run, UserError, uuid, type ActionState } from "@/server/action";
import type { Context } from "@/server/context";
import { hmacHex, randomToken, sha256 } from "@/server/crypto";
import { emailIsLive, sendEmail } from "@/server/email/send";
import { env } from "@/server/env";
import { revoke, storeSecret } from "@/server/integrations/oauth";
import { syncMailboxes } from "@/server/integrations/sync";
import { adminClient, check, must } from "@/server/supabase";

const audit = async (ctx: Context, what: string) => check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "settings.updated", p_type: "settings", p_id: ctx.org.id, p_details: { what } }));
const list = z.string().transform((s) => [...new Set(s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))]);

// ── Formulaires ──
const fieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/), label: z.string().trim().min(1, "Chaque question doit avoir un intitulé.").max(200), type: z.enum(FIELD_TYPES), role: z.enum(FIELD_ROLES).nullable(),
  step: z.number().int().min(0).max(9), required: z.boolean(), help: z.string().max(300), unit: z.string().max(12), options: z.array(optionSchema).max(60), visible_if: z.array(conditionSchema).max(5),
});
export async function saveForm(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({
    id: uuid, name: z.string().trim().min(1, "Donnez un nom au formulaire.").max(120), title: z.string().trim().min(1, "Indiquez un titre.").max(160), intro: z.string().trim().max(500), success_message: z.string().trim().min(1).max(300), privacy_notice: z.string().trim().max(1000),
    accent_color: z.string().regex(/^#[0-9a-f]{6}$/i), allowed_origins: list, published: checkbox, steps: json(z.array(z.string().trim().min(1, "Chaque étape doit avoir un titre.").max(80)).min(1).max(10)), fields: json(z.array(fieldSchema).min(1, "Ajoutez au moins une question.").max(60)),
  }), "admin", async (ctx, { id, fields, allowed_origins, ...data }) => {
    const origins = allowed_origins.map((o) => { try { const u = new URL(o); if (/^https?:$/.test(u.protocol)) return u.origin; } catch { /* message ci-dessous */ } throw new UserError(`Site invalide : ${o}. Exemple attendu : https://www.exemple.fr`); });
    const keys = fields.map((f) => f.key), roles = fields.flatMap((f) => f.role ?? []);
    if (new Set(keys).size !== keys.length || new Set(roles).size !== roles.length) throw new UserError("Deux questions ont le même identifiant ou le même rôle.");
    const email = fields.find((f) => f.role === "contact_email");
    if (data.published && (!email?.required || email.visible_if.length)) throw new UserError("Un formulaire publié doit toujours demander l'email du contact.");
    for (const f of fields) {
      if (f.step >= data.steps.length) throw new UserError(`« ${f.label} » est dans une étape supprimée.`);
      if ((f.type === "select" || f.type === "multiselect") && !f.options.length) throw new UserError(`Ajoutez des choix à « ${f.label} ».`);
      if (new Set(f.options.map((o) => o.value)).size !== f.options.length) throw new UserError(`Deux choix de « ${f.label} » sont identiques.`);
      for (const c of f.visible_if) if (c.field === f.key || !keys.includes(c.field)) throw new UserError(`La condition d'affichage de « ${f.label} » vise une question qui n'existe pas.`);
    }
    check(await ctx.db.rpc("save_form", { p_org: ctx.org.id, p_form: id, p_data: { ...data, allowed_origins: origins }, p_fields: fields as unknown as FieldDef[] as never }));
    await audit(ctx, "form");
    return "Formulaire enregistré.";
  });
}
export async function duplicateForm(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    const src = must(await ctx.db.from("forms").select("*, form_fields(*)").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    const { title, intro, success_message, privacy_notice, steps, accent_color } = src;
    const copy = must(await ctx.db.from("forms").insert({ org_id: ctx.org.id, name: `${src.name} (copie)`, title, intro, success_message, privacy_notice, steps, accent_color }).select("id").maybeSingle());
    check(await ctx.db.from("form_fields").insert(src.form_fields.map((f) => ({ org_id: ctx.org.id, form_id: copy.id, key: f.key, label: f.label, type: f.type, role: f.role, step: f.step, position: f.position, required: f.required, help: f.help, unit: f.unit, options: f.options!, visible_if: f.visible_if! }))));
    redirect(`/app/${ctx.org.slug}/formulaires/${copy.id}`);
  });
}

// ── Prestations et tarifs ──
export async function saveService(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: z.union([uuid, z.literal("")]).default(""), name: z.string().trim().min(2, "Donnez un nom à la prestation.").max(120), keywords: list, requires_visit: checkbox, active: checkbox }), "admin", async (ctx, { id, ...data }) => {
    if (id) must(await ctx.db.from("services").update(data).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    else {
      const key = data.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 50) || "prestation";
      check(await ctx.db.from("services").insert({ org_id: ctx.org.id, key, ...data, active: true, position: 100 }));
      return `Prestation ajoutée. Pour la proposer aux prospects, ajoutez le choix « ${key} » à votre formulaire.`;
    }
  });
}
export async function savePricingRule(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({
    id: z.union([uuid, z.literal("")]).default(""), service_id: uuid, name: z.string().trim().min(2, "Donnez un nom à la règle.").max(120), billing_model: z.enum(["hourly", "per_unit", "flat"]), unit_price: euros, unit_label: z.string().trim().min(1, "Indiquez l'unité.").max(20),
    quantity_field: z.string().max(60), units_per_hour: z.union([z.literal("").transform(() => null), decimal]), coefficient: decimal, frequency_field: z.string().max(60), travel_fee: euros, minimum: euros, vat_rate: decimal, priority: z.coerce.number().int().min(-100).max(100),
    active: checkbox, frequencies: json(frequencySchema), discounts: json(discountsSchema), conditions: json(z.array(conditionSchema).max(5)),
  }), "admin", async (ctx, { id, unit_price, travel_fee, minimum, ...r }) => {
    if (unit_price <= 0) throw new UserError("Le tarif doit être supérieur à 0.");
    if (r.billing_model !== "flat" && !r.quantity_field) throw new UserError("Choisissez la question qui donne la quantité.");
    if (r.coefficient <= 0 || r.vat_rate < 0 || r.vat_rate > 100 || (r.units_per_hour !== null && r.units_per_hour <= 0)) throw new UserError("Vérifiez le coefficient, la cadence et la TVA.");
    if (r.frequency_field && !Object.keys(r.frequencies).length) throw new UserError("Indiquez le nombre d'interventions pour au moins une fréquence.");
    const row = { ...r, quantity_field: r.billing_model === "flat" ? null : r.quantity_field, frequency_field: r.frequency_field || null, units_per_hour: r.billing_model === "hourly" ? r.units_per_hour : null, unit_price_cents: unit_price, travel_fee_cents: travel_fee, minimum_cents: minimum, is_demo: ctx.org.is_demo };
    if (id) must(await ctx.db.from("pricing_rules").update(row).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    else check(await ctx.db.from("pricing_rules").insert({ ...row, org_id: ctx.org.id }));
    await audit(ctx, "pricing");
    return "Règle tarifaire enregistrée.";
  });
}
export async function deletePricingRule(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => { must(await ctx.db.from("pricing_rules").delete().eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle()); await audit(ctx, "pricing"); return "Règle supprimée."; });
}

// ── Paramètres ──
async function patchSettings(ctx: Context, patch: object, name?: string) {
  const settings = settingsSchema.parse({ ...ctx.org.settings, ...patch });
  must(await ctx.db.from("organizations").update({ settings, ...(name ? { name } : {}) }).eq("id", ctx.org.id).select("id").maybeSingle());
  await audit(ctx, "organization");
}
const optionalEmail = z.union([z.email("Adresse email invalide."), z.literal("")]);
export async function saveCompany(_: ActionState, form: FormData): Promise<ActionState> {
  const t = (n = 200) => z.string().trim().max(n);
  return run(form, z.object({ name: t(120).min(2, "Indiquez le nom."), legal_name: t(), address: t(300), phone: t(30), siret: t(20), vat_number: t(20), quote_terms: t(3000), quote_validity_days: z.coerce.number().int().min(1).max(365), notification_email: optionalEmail, reply_to: optionalEmail, ai_enabled: checkbox }), "admin", async (ctx, { name, ...patch }) => patchSettings(ctx, patch, name));
}
export async function saveVisits(_: ActionState, form: FormData): Promise<ActionState> {
  const weekdays = form.getAll("weekdays").map(Number);
  form.delete("weekdays");
  return run(form, z.object({ duration_minutes: z.coerce.number().int().min(15).max(480), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/), notice_hours: z.coerce.number().int().min(0).max(720) }), "admin", async (ctx, v) => {
    if (v.start >= v.end) throw new UserError("L'heure de fin doit suivre l'heure de début.");
    await patchSettings(ctx, { visits: { ...v, weekdays } });
  });
}
export async function saveQualification(_: ActionState, form: FormData): Promise<ActionState> {
  const required_fields = form.getAll("required_fields").map(String);
  form.delete("required_fields");
  return run(form, z.object({ zones: list, urgent_within_days: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(365)]), urgent_keywords: list, visit_rules: json(z.unknown()) }), "admin", async (ctx, i) => {
    const q = qualificationSchema.safeParse({ ...i, required_fields });
    if (!q.success) throw new UserError(q.error.issues[0].path[0] === "zones" ? "Les zones sont des débuts de code postal, par exemple 77 ou 75011." : "Vérifiez les règles de visite.");
    must(await ctx.db.from("organizations").update({ qualification: q.data }).eq("id", ctx.org.id).select("id").maybeSingle());
    await audit(ctx, "qualification");
    return "Règles enregistrées. Elles s'appliquent aux prochaines demandes.";
  });
}
export async function saveTemplate(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, subject: z.string().trim().min(1, "Indiquez un objet.").max(300), body: z.string().trim().min(1, "Écrivez un message.").max(10_000) }), "admin", async (ctx, { id, subject, body }) => {
    const unknown = [...`${subject} ${body}`.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).filter((v) => !(TEMPLATE_VARIABLES as readonly string[]).includes(v));
    if (unknown.length) throw new UserError(`Variable inconnue : ${unknown.join(", ")}`);
    must(await ctx.db.from("email_templates").update({ subject, body, updated_at: new Date().toISOString() }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return "Modèle enregistré.";
  });
}

// ── Équipe ──
export async function inviteMember(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ email: z.email("Adresse email invalide.").trim().toLowerCase(), role: z.enum(["admin", "member", "viewer"]) }), "admin", async (ctx, { email, role }) => {
    if (ctx.org.is_demo) throw new UserError("Les invitations sont désactivées en démonstration.");
    if (!emailIsLive() && process.env.NODE_ENV === "production") throw new UserError("Configurez l'envoi d'emails avant d'inviter des membres.");
    const token = randomToken();
    check(await ctx.db.from("invitations").delete().eq("org_id", ctx.org.id).eq("email", email).is("accepted_at", null));
    check(await ctx.db.from("invitations").insert({ org_id: ctx.org.id, email, role, token_hash: sha256(token), created_by: ctx.user.id }));
    const url = `${env().APP_URL}/invitation/${token}`;
    if (!emailIsLive()) return { ok: true, message: "Mode développement, email non envoyé. Lien d'invitation :", data: url };
    const res = await sendEmail(adminClient(), ctx.org, { to: email, subject: `Rejoignez ${ctx.org.name} sur ADV Manager`, body: `Bonjour,\n\n${ctx.user.name} vous invite à rejoindre ${ctx.org.name}.\n\n${url}\n\nCe lien est valable 7 jours.` });
    // Le lien donne accès à l'espace : il ne doit pas rester lisible dans l'historique des messages.
    await adminClient().from("email_messages").update({ body_text: "Invitation envoyée (lien masqué)." }).eq("id", res.messageId);
    if (res.status === "failed") throw new UserError(`L'invitation n'est pas partie : ${res.error}`);
    return "Invitation envoyée.";
  });
}
export async function cancelInvitation(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => { check(await ctx.db.from("invitations").delete().eq("org_id", ctx.org.id).eq("id", id)); return "Invitation annulée."; });
}
export async function setMemberRole(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ user_id: uuid, role: z.enum(["owner", "admin", "member", "viewer", "remove"]) }), "admin", async (ctx, { user_id, role }) => {
    if (ctx.org.is_demo) throw new UserError("L'équipe ne peut pas être modifiée en démonstration.");
    const t = ctx.db.from("memberships");
    must(await (role === "remove" ? t.delete() : t.update({ role })).eq("org_id", ctx.org.id).eq("user_id", user_id).select("user_id").maybeSingle());
    return role === "remove" ? "Membre retiré." : "Rôle modifié.";
  });
}

// ── Intégrations ──
export async function disconnect(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    const c = must(await ctx.db.from("integration_connections").select("id, provider").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    if (c.provider !== "calcom") await revoke(adminClient(), c.id, c.provider as "google" | "microsoft");
    check(await adminClient().from("integration_connections").delete().eq("id", c.id));
    if (c.provider === "calcom") await patchSettings(ctx, { calcom_url: "" });
    check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "integration.disconnected", p_type: "integration", p_id: c.id, p_details: { provider: c.provider } }));
    return "Intégration déconnectée.";
  });
}
export async function syncNow(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({}), "member", async (ctx) => {
    const report = await syncMailboxes(ctx.org.id);
    const failed = report.find((r) => r.error);
    if (failed) throw new UserError(`La lecture a échoué : ${failed.error}. Reconnectez la boîte si le problème persiste.`);
    const n = report.reduce((s, r) => s + (r.counts.created ?? 0) + (r.counts.linked ?? 0) + (r.counts.review ?? 0), 0);
    return n ? `${n} message${n > 1 ? "s" : ""} traité${n > 1 ? "s" : ""}.` : "Aucun nouveau message commercial.";
  });
}
export async function connectCalcom(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ url: z.url("Adresse invalide.").refine((u) => u.startsWith("https://"), "L'adresse doit commencer par https://") }), "admin", async (ctx, { url }) => {
    if (ctx.org.is_demo) throw new UserError("Les intégrations réelles sont désactivées en démonstration.");
    const secret = hmacHex(randomToken(), ctx.org.id);
    const c = must(await adminClient().from("integration_connections").upsert({ org_id: ctx.org.id, provider: "calcom", status: "active", config: { url }, created_by: ctx.user.id }, { onConflict: "org_id,provider" }).select("id").single());
    await storeSecret(adminClient(), c.id, { secret });
    await patchSettings(ctx, { calcom_url: url });
    check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "integration.connected", p_type: "integration", p_id: c.id, p_details: { provider: "calcom" } }));
    return { ok: true, message: "Copiez ce secret dans le webhook Cal.com. Il ne sera plus affiché :", data: secret };
  });
}
