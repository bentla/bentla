import { describe, expect, it } from "vitest";
import { validateAnswers, visibleFields, normalizePhone } from "@/core/form";
import { findDuplicate, qualify } from "@/core/qualification";
import { lineTotal, priceRequest, quoteTotals, type PricingRule } from "@/core/pricing";
import { planAttempts, renderTemplate, stopReason } from "@/core/workflows";
import { availableSlots, parisToUtc } from "@/core/slots";
import { heuristicAnalysis, stripQuotedText, verifyExtraction } from "@/core/extraction";
import { qualificationSchema, settingsSchema, type FieldDef } from "@/core/types";
import { SECTORS } from "@/sectors";

const fields = SECTORS.cleaning.template.form.fields as FieldDef[];
const services = [
  { id: "s1", key: "office_cleaning", name: "Bureaux", keywords: ["bureaux"], requires_visit: false, active: true },
  { id: "s2", key: "end_of_works", name: "Fin de chantier", keywords: ["fin de chantier"], requires_visit: true, active: true },
];
const config = qualificationSchema.parse({ required_fields: ["surface"], zones: ["77"], urgent_within_days: 7, urgent_keywords: ["urgent"], visit_rules: [{ label: "Grande surface", conditions: [{ field: "surface", op: "gte", value: 1000 }] }] });
const full = { service: "office_cleaning", premises_type: "office", surface: 250, frequency: "weekly", address: "1 rue X", postal_code: "77100", contact_name: "Léa", contact_email: "lea@ex.fr" };
const now = new Date("2026-03-02T10:00:00Z");
const q = (answers: object, extra = {}) => qualify({ answers: answers as never, fields, services, config, now, ...extra });

describe("formulaire", () => {
  it("n'affiche que les questions pertinentes", () => {
    expect(visibleFields(fields, { premises_type: "office" }).some((f) => f.key === "floors")).toBe(false);
    expect(visibleFields(fields, { premises_type: "building" }).some((f) => f.key === "floors")).toBe(true);
  });
  it("ignore les réponses à des champs masqués ou inconnus", () => {
    const r = validateAnswers(fields, { ...full, floors: "3", admin: "1" }, { enforceRequired: true });
    expect(r.errors).toEqual({});
    expect(r.answers).not.toHaveProperty("floors");
    expect(r.answers).not.toHaveProperty("admin");
  });
  it("refuse les valeurs invalides et les obligatoires manquants", () => {
    const r = validateAnswers(fields, { ...full, surface: "-5", service: "pirate", contact_email: "x" }, { enforceRequired: true });
    expect(Object.keys(r.errors).sort()).toEqual(["contact_email", "service", "surface"]);
  });
  it("résiste aux conditions circulaires", () => {
    const f = (key: string, dep: string): FieldDef => ({ key, label: key, type: "text", step: 0, required: true, options: [], visible_if: [{ field: dep, op: "filled" }] });
    expect(visibleFields([f("a", "b"), f("b", "a")], { a: "1", b: "1" })).toEqual([]);
  });
  it("normalise les téléphones français", () => {
    expect(normalizePhone("+33 6 12 34 56 78")).toBe("0612345678");
    expect(normalizePhone("06.12")).toBeNull();
  });
});

describe("qualification", () => {
  it("qualifie une demande complète", () => {
    expect(q(full)).toMatchObject({ status: "qualified", completeness: 100, inServiceArea: true, needsReview: false, serviceId: "s1" });
  });
  it("signale une information manquante sans l'inventer", () => {
    const r = q({ ...full, surface: undefined });
    expect(r).toMatchObject({ status: "missing_info", missing: ["surface"] });
    expect(r.completeness).toBeLessThan(100);
  });
  it("détecte zone, urgence, visite et doublon", () => {
    expect(q({ ...full, postal_code: "13001" })).toMatchObject({ status: "new", inServiceArea: false, needsReview: true });
    expect(q({ ...full, start_date: "2026-03-05" }).isUrgent).toBe(true);
    expect(q({ ...full, description: "c'est urgent" }).isUrgent).toBe(true);
    expect(q({ ...full, description: "les insurgents" }).isUrgent).toBe(false);
    expect(q({ ...full, surface: 1500 })).toMatchObject({ status: "visit_to_schedule", visitReason: "Grande surface" });
    expect(q({ ...full, surface: 1500 }, { visitOverride: false }).status).toBe("qualified");
    expect(q(full, { hasDuplicate: true }).needsReview).toBe(true);
  });
  it("laisse la zone indéterminée sans règle définie", () => {
    expect(qualify({ answers: full, fields, services, config: { ...config, zones: [] }, now }).inServiceArea).toBeNull();
  });
  it("ne confond pas deux sites d'un même client", () => {
    const base = { email: "a@b.fr", phone: null, company: null, serviceId: "s1" };
    expect(findDuplicate({ ...base, postal: "77100" }, [{ ...base, id: "x", postal: "77100" }])).toBe("x");
    expect(findDuplicate({ ...base, postal: "77100" }, [{ ...base, id: "x", postal: "75001" }])).toBeNull();
    expect(findDuplicate({ ...base, email: null, postal: null }, [{ ...base, email: null, id: "x", postal: null }])).toBeNull();
  });
});

const rule: PricingRule = { id: "r", service_id: "s1", name: "m²", billing_model: "per_unit", unit_price_cents: 40, unit_label: "m²", quantity_field: "surface", units_per_hour: null, coefficient: 1, frequency_field: "frequency", frequencies: { weekly: { occurrences: 4.33, period: "month" } }, travel_fee_cents: 1500, minimum_cents: 6000, vat_rate: 20, discounts: [{ min_occurrences: 4, percent: 5 }], conditions: [], priority: 0, active: true, is_demo: true };
const price = (answers: object, rules = [rule], serviceId: string | null = "s1") => priceRequest({ serviceId, serviceName: "Bureaux", answers: answers as never, fields, rules });

describe("tarification", () => {
  it("calcule au m² avec déplacement, fréquence et remise", () => {
    const r = price(full);
    if (!r.ok) throw new Error(r.message);
    expect(r.lines).toEqual([
      expect.objectContaining({ quantity: 4.33, unit_price_cents: 10000, discount_percent: 5 }),
      expect.objectContaining({ quantity: 4.33, unit_price_cents: 1500, discount_percent: 0 }),
    ]);
    expect(quoteTotals(r.lines)).toEqual({ subtotal: 47630, discount: 0, net: 47630, vat: 9526, total: 57156 });
  });
  it("applique le minimum et le tarif horaire", () => {
    const min = price({ ...full, surface: 50 });
    expect(min.ok && min.lines[0].unit_price_cents).toBe(6000);
    const h = price(full, [{ ...rule, billing_model: "hourly", unit_price_cents: 3000, units_per_hour: 200, coefficient: 1.2, minimum_cents: 0 }]);
    expect(h.ok && h.lines[0].unit_price_cents).toBe(4500); // 250/200 = 1,25 h × 30 € × 1,2
  });
  it("ne produit jamais de prix sans donnée ou sans règle", () => {
    expect(price({ ...full, surface: undefined })).toMatchObject({ ok: false, reason: "missing_data", missing: ["surface"] });
    expect(price({ ...full, frequency: "daily" })).toMatchObject({ ok: false, reason: "unmapped_frequency" });
    expect(price(full, [])).toMatchObject({ ok: false, reason: "no_rule" });
    expect(price(full, [{ ...rule, active: false }])).toMatchObject({ ok: false, reason: "no_rule" });
    expect(price(full, [rule], null)).toMatchObject({ ok: false, reason: "no_service" });
    const cond = { ...rule, conditions: [{ field: "floors", op: "gt" as const, value: 2 }], priority: 5 };
    expect(price(full, [cond, rule])).toMatchObject({ ok: false, reason: "missing_data", missing: ["floors"] });
  });
  it("arrondit sans erreur de virgule flottante", () => {
    expect(lineTotal({ quantity: 1.005, unit_price_cents: 100, discount_percent: 0 })).toBe(101);
  });
});

describe("automatisations", () => {
  const w = { key: "quote_followup" as const, delay_hours: 96, repeat_hours: 168, max_attempts: 3, enabled_at: "2026-01-01T00:00:00Z" };
  it("planifie les relances et ignore celles antérieures à l'activation", () => {
    expect(planAttempts(w, now).map((a) => a.at.toISOString())).toEqual(["2026-03-06T10:00:00.000Z", "2026-03-13T10:00:00.000Z", "2026-03-20T10:00:00.000Z"]);
    expect(planAttempts({ ...w, enabled_at: "2026-03-10T00:00:00Z" }, now).map((a) => a.attempt)).toEqual([2, 3]);
    expect(planAttempts({ ...w, enabled_at: null }, now)).toEqual([]);
  });
  it("s'arrête sur réponse, refus, acceptation, désinscription et statut incompatible", () => {
    const contact = { email: "a@b.fr", unsubscribed_at: null, erased_at: null };
    const base = { key: "quote_followup" as const, now, workflowEnabled: true, contact, request: { status: "quote_sent" as const }, quote: { status: "sent" as const, valid_until: "2026-04-01", contract_end_date: null } };
    expect(stopReason(base)).toBeNull();
    expect(stopReason({ ...base, repliedSince: true })).toBe("Réponse reçue");
    expect(stopReason({ ...base, quote: { ...base.quote, status: "accepted" } })).toBe("Devis accepté");
    expect(stopReason({ ...base, quote: { ...base.quote, status: "refused" } })).toBe("Devis refusé");
    expect(stopReason({ ...base, quote: { ...base.quote, valid_until: "2026-03-01" } })).toBe("Devis expiré");
    expect(stopReason({ ...base, contact: { ...contact, unsubscribed_at: "x" } })).toBe("Contact désinscrit");
    expect(stopReason({ ...base, request: { status: "qualified" } })).toBe("Statut incompatible");
    expect(stopReason({ ...base, workflowEnabled: false })).toBe("Automatisation désactivée");
  });
  it("signale les variables inconnues d'un modèle", () => {
    expect(renderTemplate("Bonjour {{contact}} {{prix_magique}}", { contact: "Léa" })).toEqual({ text: "Bonjour Léa ", unknown: ["prix_magique"] });
  });
});

describe("créneaux", () => {
  it("gère les changements d'heure de Paris", () => {
    expect(parisToUtc("2026-01-15", "09:00").toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(parisToUtc("2026-07-15", "09:00").toISOString()).toBe("2026-07-15T07:00:00.000Z");
    expect(parisToUtc("2026-03-29", "09:00").toISOString()).toBe("2026-03-29T07:00:00.000Z");
  });
  it("respecte horaires, préavis et occupations", () => {
    const cfg = settingsSchema.parse({}).visits;
    const s = availableSlots(cfg, [{ start: "2026-03-04T10:30:00Z", end: "2026-03-04T11:30:00Z" }], now, { days: 7 });
    expect(s[0].start).toBe("2026-03-04T12:00:00.000Z"); // 48 h de préavis, puis plage occupée
    expect(s.every((x) => ![0, 6].includes(new Date(x.start).getUTCDay()))).toBe(true);
  });
});

describe("analyse d'emails", () => {
  const body = "Bonjour,\nPouvez-vous me faire un devis pour le nettoyage de nos bureaux (1 200 m²) à Meaux 77100, 2 fois par semaine ?\nTél : 06 12 34 56 78";
  it("extrait uniquement ce qui est écrit", () => {
    const a = heuristicAnalysis({ subject: "Devis", body, fields, inQuoteThread: false });
    expect(a.classification).toBe("quote_request");
    expect(Object.fromEntries(a.fields.map((f) => [f.field, f.value]))).toMatchObject({ surface: 1200, postal_code: "77100", frequency: "twice_weekly", contact_phone: "0612345678" });
    expect(a.fields.some((f) => f.field === "address")).toBe(false);
  });
  it("rejette une valeur inventée ou une citation absente", () => {
    const v = (field: string, value: string | number, evidence: string) => verifyExtraction(body, fields, [{ field, value, evidence }]);
    expect(v("surface", 1200, "1 200 m²")).toHaveLength(1);
    expect(v("surface", 900, "1 200 m²")).toHaveLength(0);
    expect(v("surface", 900, "900 m²")).toHaveLength(0);
    expect(v("company_name", "ACME", "nos bureaux")).toHaveLength(0);
    expect(v("role", "admin", "bureaux")).toHaveLength(0);
  });
  it("classe les réponses et doute en cas de signaux contraires", () => {
    const c = (t: string) => heuristicAnalysis({ subject: "Re: devis", body: t, fields, inQuoteThread: true });
    expect(c("Bon pour accord, merci").classification).toBe("acceptance");
    expect(c("Nous ne donnerons pas suite.").classification).toBe("refusal");
    expect(c("Bon pour accord mais il faut modifier la date").confidence).toBeLessThan(0.5);
  });
  it("retire l'historique cité", () => {
    expect(stripQuotedText("Merci\n\nLe lun. 2 mars 2026 à 10:00, X <x@y.fr> a écrit :\n> bon pour accord")).toBe("Merci");
  });
});

describe("secteurs", () => {
  it.each(Object.entries(SECTORS))("%s : modèle cohérent et sans tarif", (_, { template: t }) => {
    const keys = t.form.fields.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of t.form.fields) {
      expect(f.step).toBeLessThan(t.form.steps.length);
      for (const c of f.visible_if) expect(keys).toContain(c.field);
    }
    for (const k of t.qualification.required_fields) expect(keys).toContain(k);
    expect(JSON.stringify(t)).not.toMatch(/price|tarif_|cents/);
    expect(t.workflows).toHaveLength(7);
  });
});
