import "server-only";
import type { Json } from "@/lib/database.types";
import { byRole, visibleFields } from "@/core/form";
import { findDuplicate, normalizeCompany, qualify } from "@/core/qualification";
import { isFilled } from "@/core/conditions";
import type { Answers, FieldDef, ServiceDef } from "@/core/types";
import { priceRequest, pricingRuleSchema, type PricingRule } from "@/core/pricing";
import type { Org } from "./context";
import { check, must, type Db, type Row } from "./supabase";

export const toField = (f: Row<"form_fields">): FieldDef => ({
  key: f.key, label: f.label, type: f.type as FieldDef["type"], role: f.role as FieldDef["role"], step: f.step, required: f.required,
  help: f.help, unit: f.unit, options: f.options as never, visible_if: f.visible_if as never,
});

export async function loadFields(db: Db, orgId: string, formId: string | null): Promise<FieldDef[]> {
  let id = formId;
  if (!id) id = (await db.from("forms").select("id").eq("org_id", orgId).eq("is_default", true).maybeSingle()).data?.id ?? null;
  if (!id) return [];
  return must(await db.from("form_fields").select("*").eq("org_id", orgId).eq("form_id", id).order("step").order("position")).map(toField);
}
export async function loadServices(db: Db, orgId: string): Promise<ServiceDef[]> {
  return must(await db.from("services").select("id, key, name, keywords, requires_visit, active").eq("org_id", orgId).order("position"));
}

async function resolveContact(db: Db, orgId: string, fields: FieldDef[], answers: Answers) {
  const email = byRole(fields, answers, "contact_email");
  const phone = byRole(fields, answers, "contact_phone");
  const name = byRole(fields, answers, "contact_name") ?? "";
  const companyName = byRole(fields, answers, "company_name");
  let companyId: string | null = null;
  if (companyName) {
    const find = () => db.from("companies").select("id").eq("org_id", orgId).ilike("name", companyName.replace(/[\\%_]/g, "\\$&")).maybeSingle();
    companyId = (await find()).data?.id ?? null;
    if (!companyId) {
      const ins = await db.from("companies").insert({ org_id: orgId, name: companyName }).select("id").maybeSingle();
      if (ins.error && ins.error.code !== "23505") check(ins);
      companyId = ins.data?.id ?? (await find()).data?.id ?? null;
    }
  }
  if (!email && !phone) return { contactId: null, companyId };
  const find = () => {
    const q = db.from("contacts").select("id").eq("org_id", orgId);
    return (email ? q.eq("email", email) : q.is("email", null).eq("phone", phone!)).limit(1).maybeSingle();
  };
  let contactId = (await find()).data?.id ?? null;
  // Un contact existant n'est jamais modifié depuis un formulaire public : n'importe qui peut saisir un email.
  if (!contactId) {
    const ins = await db.from("contacts").insert({ org_id: orgId, name, email, phone, company_id: companyId }).select("id").maybeSingle();
    if (ins.error && ins.error.code !== "23505") check(ins);
    contactId = ins.data?.id ?? (await find()).data?.id ?? null;
  }
  return { contactId, companyId };
}

async function evaluateRequest(db: Db, org: Org, formId: string | null, answers: Answers, opts: { selfId?: string; createdAt?: string; visitOverride?: boolean | null; duplicateDismissed?: boolean }) {
  const [fields, services] = await Promise.all([loadFields(db, org.id, formId), loadServices(db, org.id)]);
  const base = { answers, fields, services, config: org.qualification, now: new Date(), visitOverride: opts.visitOverride };
  const q = qualify(base);
  const norm = {
    email: byRole(fields, answers, "contact_email"), phone: byRole(fields, answers, "contact_phone"),
    company: normalizeCompany(byRole(fields, answers, "company_name")), postal: q.postalCode, serviceId: q.serviceId,
  };
  let duplicateOf: string | null = null;
  if (!opts.duplicateDismissed) {
    const before = opts.createdAt ?? new Date().toISOString();
    const since = new Date(Date.parse(before) - 90 * 864e5).toISOString();
    const probes = ([["email_norm", norm.email], ["phone_norm", norm.phone], ["company_norm", norm.company]] as const).filter(([, v]) => v);
    const rows = (await Promise.all(probes.map(async ([col, v]) => {
      let sel = db.from("quote_requests").select("id, email_norm, phone_norm, company_norm, postal_code, service_id").eq("org_id", org.id).eq(col, v!)
        .gte("created_at", since).lt("created_at", before).neq("status", "refused").order("created_at", { ascending: false }).limit(20);
      if (opts.selfId) sel = sel.neq("id", opts.selfId);
      return must(await sel);
    }))).flat();
    duplicateOf = findDuplicate(norm, rows.map((r) => ({ id: r.id, email: r.email_norm, phone: r.phone_norm, company: r.company_norm, postal: r.postal_code, serviceId: r.service_id })));
  }
  const result = qualify({ ...base, hasDuplicate: duplicateOf !== null });
  return {
    fields, result, norm, duplicateOf,
    columns: {
      service_id: result.serviceId, email_norm: norm.email, phone_norm: norm.phone, company_norm: norm.company, postal_code: norm.postal,
      completeness: result.completeness, missing_fields: result.missing, in_service_area: result.inServiceArea, is_urgent: result.isUrgent,
      requires_visit: result.requiresVisit, duplicate_of: duplicateOf, needs_review: result.needsReview,
      review_reasons: [...result.reviewReasons, ...(result.urgencyReason ? [`Urgence : ${result.urgencyReason}`] : []), ...(result.visitReason ? [`Visite : ${result.visitReason}`] : [])],
    },
  };
}

export async function createRequest(db: Db, org: Org, input: { formId: string | null; source: "form" | "email" | "manual"; answers: Answers; idempotencyKey?: string; assignedTo?: string | null }) {
  if (input.idempotencyKey) {
    const { data } = await db.from("quote_requests").select("*").eq("org_id", org.id).eq("idempotency_key", input.idempotencyKey).maybeSingle();
    if (data) return { request: data, created: false };
  }
  const e = await evaluateRequest(db, org, input.formId, input.answers, {});
  const { contactId, companyId } = await resolveContact(db, org.id, e.fields, input.answers);
  const res = await db.from("quote_requests").insert({
    org_id: org.id, form_id: input.formId, source: input.source, answers: input.answers as NonNullable<Json>, contact_id: contactId, company_id: companyId,
    status: e.result.status, idempotency_key: input.idempotencyKey ?? null, assigned_to: input.assignedTo ?? null, ...e.columns,
  }).select("*").maybeSingle();
  if (res.error?.code === "23505" && input.idempotencyKey) {
    return { request: must(await db.from("quote_requests").select("*").eq("org_id", org.id).eq("idempotency_key", input.idempotencyKey).maybeSingle()), created: false };
  }
  return { request: must(res), created: true };
}

const PRE_QUOTE = ["new", "missing_info", "qualified", "visit_to_schedule"];
/** Recalcule la qualification. Le statut ne change que tant que la demande n'est pas entrée en phase de devis. */
export async function requalify(db: Db, org: Org, requestId: string, patch?: { answers?: Answers; visit_override?: boolean | null; duplicate_dismissed?: boolean }) {
  const r = must(await db.from("quote_requests").select("*").eq("org_id", org.id).eq("id", requestId).maybeSingle());
  const answers = patch?.answers ?? (r.answers as Answers);
  const visitOverride = patch?.visit_override !== undefined ? patch.visit_override : r.visit_override;
  const dismissed = patch?.duplicate_dismissed ?? r.duplicate_dismissed;
  const e = await evaluateRequest(db, org, r.form_id, answers, { selfId: r.id, createdAt: r.created_at, visitOverride, duplicateDismissed: dismissed });
  const contact = r.contact_id ? {} : await resolveContact(db, org.id, e.fields, answers).then((c) => ({ contact_id: c.contactId, company_id: c.companyId }));
  return must(await db.from("quote_requests").update({
    answers: answers as NonNullable<Json>, visit_override: visitOverride, duplicate_dismissed: dismissed, ...contact, ...e.columns,
    ...(PRE_QUOTE.includes(r.status) ? { status: e.result.status } : {}),
  }).eq("org_id", org.id).eq("id", r.id).select("*").maybeSingle());
}

/** Libellés des champs manquants encore visibles pour cette demande. */
export function missingLabels(fields: FieldDef[], r: { answers: Json; missing_fields: string[] }): string[] {
  const a = r.answers as Answers;
  return visibleFields(fields, a).filter((f) => r.missing_fields.includes(f.key) && !isFilled(a[f.key])).map((f) => f.label);
}

export async function loadRules(db: Db, orgId: string): Promise<PricingRule[]> {
  return must(await db.from("pricing_rules").select("*").eq("org_id", orgId)).map((r) => pricingRuleSchema.parse(r));
}
export async function computePricing(db: Db, org: Org, r: Row<"quote_requests">) {
  const [fields, services, rules] = await Promise.all([loadFields(db, org.id, r.form_id), loadServices(db, org.id), loadRules(db, org.id)]);
  return priceRequest({ serviceId: r.service_id, serviceName: services.find((s) => s.id === r.service_id)?.name ?? "", answers: r.answers as Answers, fields, rules });
}
