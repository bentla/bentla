import { evaluateAll, isFilled } from "./conditions";
import { z } from "zod";
import { conditionSchema, type Answers, type FieldDef } from "./types";

export const frequencySchema = z.record(z.string(), z.object({ occurrences: z.number().positive().max(1000), period: z.enum(["once", "month"]) }));
export const discountsSchema = z.array(z.object({ min_occurrences: z.number().nonnegative(), percent: z.number().min(0).max(100) }));

export const pricingRuleSchema = z.object({
  id: z.string(), service_id: z.string(), name: z.string(),
  billing_model: z.enum(["hourly", "per_unit", "flat"]),
  unit_price_cents: z.number().int().positive(),
  unit_label: z.string(),
  quantity_field: z.string().nullable(),
  units_per_hour: z.number().positive().nullable(),
  coefficient: z.number().positive(),
  frequency_field: z.string().nullable(),
  frequencies: frequencySchema,
  travel_fee_cents: z.number().int().nonnegative(),
  minimum_cents: z.number().int().nonnegative(),
  vat_rate: z.number().min(0).max(100),
  discounts: discountsSchema,
  conditions: z.array(conditionSchema),
  priority: z.number(), active: z.boolean(), is_demo: z.boolean(),
});
export type PricingRule = z.infer<typeof pricingRuleSchema>;

export interface QuoteLine {
  description: string; quantity: number; unit: string; unit_price_cents: number; discount_percent: number; vat_rate: number;
}
export type PricingResult =
  | { ok: true; rule: PricingRule; period: "once" | "month"; lines: QuoteLine[]; explanation: string[] }
  | { ok: false; reason: "no_service" | "no_rule" | "missing_data" | "unmapped_frequency"; missing: string[]; message: string };

export function priceRequest(input: { serviceId: string | null; serviceName: string; answers: Answers; fields: FieldDef[]; rules: PricingRule[] }): PricingResult {
  const { serviceId, answers, fields, rules } = input;
  const label = (key: string) => fields.find((f) => f.key === key)?.label ?? key;
  const fail = (reason: Extract<PricingResult, { ok: false }>["reason"], message: string, missing: string[] = []): PricingResult => ({ ok: false, reason, message, missing });
  if (!serviceId) return fail("no_service", "La prestation n'est pas identifiée.");

  const candidates = rules.filter((r) => r.active && r.service_id === serviceId).sort((a, b) => b.priority - a.priority);
  let rule: PricingRule | undefined;
  for (const r of candidates) {
    // Une règle conditionnelle dont une donnée manque ne peut être ni retenue ni écartée.
    const unknown = r.conditions.filter((c) => !["filled", "empty"].includes(c.op) && !isFilled(answers[c.field])).map((c) => c.field);
    if (unknown.length) return missingData([...new Set(unknown)]);
    if (evaluateAll(r.conditions, answers)) { rule = r; break; }
  }
  if (!rule) return fail("no_rule", "Aucune règle tarifaire active ne s'applique à cette demande.");

  const missing: string[] = [];
  if (rule.billing_model !== "flat" && rule.quantity_field && !(Number(answers[rule.quantity_field]) > 0)) missing.push(rule.quantity_field);
  if (rule.frequency_field && !isFilled(answers[rule.frequency_field])) missing.push(rule.frequency_field);
  if (missing.length) return missingData(missing);

  let occurrences = 1;
  let period: "once" | "month" = "once";
  if (rule.frequency_field) {
    const raw = String(answers[rule.frequency_field]);
    const f = rule.frequencies[raw];
    if (!f) return fail("unmapped_frequency", `La fréquence « ${fields.find((x) => x.key === rule.frequency_field)?.options.find((o) => o.value === raw)?.label ?? raw} » n'a pas d'équivalence tarifaire.`);
    ({ occurrences, period } = f);
  }

  const explanation: string[] = [];
  const qty = rule.quantity_field ? Number(answers[rule.quantity_field]) : 1;
  let base: number;
  let detail = "";
  if (rule.billing_model === "per_unit") {
    base = qty * rule.unit_price_cents * rule.coefficient;
    detail = ` — ${fr(qty)} ${rule.unit_label}`;
    explanation.push(`${fr(qty)} ${rule.unit_label} × ${euro(rule.unit_price_cents)}`);
  } else if (rule.billing_model === "hourly") {
    // Sans cadence, le champ de quantité exprime directement des heures.
    const hours = rule.units_per_hour ? Math.ceil((qty / rule.units_per_hour) * 4) / 4 : qty;
    base = hours * rule.unit_price_cents * rule.coefficient;
    detail = ` — ${fr(hours)} h`;
    explanation.push(rule.units_per_hour ? `${fr(qty)} ${rule.unit_label} ÷ ${fr(rule.units_per_hour)} ${rule.unit_label}/h = ${fr(hours)} h (arrondi au quart d'heure)` : `${fr(hours)} h`, `${fr(hours)} h × ${euro(rule.unit_price_cents)}`);
  } else {
    base = rule.unit_price_cents * rule.coefficient;
    explanation.push(`Forfait ${euro(rule.unit_price_cents)}`);
  }
  if (rule.coefficient !== 1) explanation.push(`Coefficient ${fr(rule.coefficient)}`);
  let perVisit = Math.round(base);
  if (perVisit < rule.minimum_cents) {
    explanation.push(`Minimum de facturation appliqué : ${euro(rule.minimum_cents)} au lieu de ${euro(perVisit)}`);
    perVisit = rule.minimum_cents;
  }
  const discount = Math.max(0, ...rule.discounts.filter((d) => period === "month" && occurrences >= d.min_occurrences).map((d) => d.percent));
  if (discount) explanation.push(`Remise de fréquence : ${fr(discount)} %`);
  explanation.push(period === "month" ? `${fr(occurrences)} interventions par mois en moyenne` : `${fr(occurrences)} intervention${occurrences > 1 ? "s" : ""}`);

  const unit = occurrences > 1 ? "interventions" : "intervention";
  const lines: QuoteLine[] = [{ description: `${input.serviceName}${detail}`, quantity: occurrences, unit, unit_price_cents: perVisit, discount_percent: discount, vat_rate: rule.vat_rate }];
  if (rule.travel_fee_cents > 0) {
    lines.push({ description: "Frais de déplacement", quantity: occurrences, unit, unit_price_cents: rule.travel_fee_cents, discount_percent: 0, vat_rate: rule.vat_rate });
    explanation.push(`Déplacement : ${euro(rule.travel_fee_cents)} par intervention`);
  }
  return { ok: true, rule, period, lines, explanation };

  function missingData(keys: string[]): PricingResult {
    return fail("missing_data", `Informations nécessaires au calcul : ${keys.map(label).join(", ")}.`, keys);
  }
}

const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
export const euro = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Division entière avec arrondi au plus proche (demi vers le haut), comme round() de Postgres sur des positifs. */
const divRound = (a: bigint, b: bigint) => (a * 2n + b) / (b * 2n);
export function lineTotal(l: Pick<QuoteLine, "quantity" | "unit_price_cents" | "discount_percent">): number {
  const q = BigInt(Math.round(l.quantity * 1000));
  const d = BigInt(10000 - Math.round(l.discount_percent * 100));
  return Number(divRound(q * BigInt(l.unit_price_cents) * d, 10_000_000n));
}
/** Aperçu côté interface. Postgres reste l'autorité ; un test vérifie que les deux calculs concordent. */
export function quoteTotals(lines: QuoteLine[], discountPercent = 0) {
  const groups = new Map<number, number>();
  for (const l of lines) groups.set(l.vat_rate, (groups.get(l.vat_rate) ?? 0) + lineTotal(l));
  let subtotal = 0, net = 0, vat = 0;
  for (const [rate, ht] of groups) {
    const n = Number(divRound(BigInt(ht) * BigInt(10000 - Math.round(discountPercent * 100)), 10_000n));
    subtotal += ht; net += n;
    vat += Number(divRound(BigInt(n) * BigInt(Math.round(rate * 100)), 10_000n));
  }
  return { subtotal, discount: subtotal - net, net, vat, total: net + vat };
}
