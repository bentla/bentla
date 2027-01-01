import { evaluateAll, isFilled } from "./conditions";
import { byRole, visibleFields } from "./form";
import type { Answers, FieldDef, QualificationConfig, RequestStatus, ServiceDef } from "./types";

export interface Qualification {
  status: Extract<RequestStatus, "new" | "missing_info" | "qualified" | "visit_to_schedule">;
  completeness: number;
  missing: string[];
  serviceId: string | null;
  postalCode: string | null;
  inServiceArea: boolean | null;
  isUrgent: boolean;
  urgencyReason: string | null;
  requiresVisit: boolean;
  visitReason: string | null;
  needsReview: boolean;
  reviewReasons: string[];
}

export interface QualificationInput {
  answers: Answers;
  fields: FieldDef[];
  services: ServiceDef[];
  config: QualificationConfig;
  now: Date;
  hasDuplicate?: boolean;
  visitOverride?: boolean | null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Recherche un mot entier : « urgent » ne doit pas être trouvé dans « insurgent ». */
export function containsWord(text: string, word: string): boolean {
  const w = fold(word).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return w !== "" && new RegExp(`(^|[^a-z0-9])${w}(?=$|[^a-z0-9])`).test(fold(text));
}

export function extractPostalCode(address: string | null): string | null {
  const all = address?.match(/\b\d{5}\b/g);
  return all ? all[all.length - 1] : null;
}

export function qualify({ answers, fields, services, config, now, hasDuplicate, visitOverride }: QualificationInput): Qualification {
  const reasons: string[] = [];
  const visible = visibleFields(fields, answers).filter((f) => f.type !== "files");
  const needed = visible.filter((f) => f.required || config.required_fields.includes(f.key));
  const missing = needed.filter((f) => !isFilled(answers[f.key])).map((f) => f.key);
  const completeness = needed.length ? Math.round(((needed.length - missing.length) / needed.length) * 100) : 100;

  const description = byRole(fields, answers, "description") ?? "";
  const serviceValue = byRole(fields, answers, "service");
  const active = services.filter((s) => s.active);
  let service = serviceValue ? active.find((s) => s.key === serviceValue) ?? null : null;
  if (!service && !serviceValue && description) {
    const hits = active.filter((s) => s.keywords.some((k) => containsWord(description, k)));
    if (hits.length === 1) service = hits[0]; // plusieurs correspondances : on ne tranche pas
  }
  if (!service) reasons.push(serviceValue ? "Prestation hors du catalogue" : "Prestation non identifiée");

  const postalCode = byRole(fields, answers, "postal_code")?.replace(/\s/g, "") ?? extractPostalCode(byRole(fields, answers, "address"));
  const inServiceArea = !config.zones.length || !postalCode ? null : config.zones.some((z) => postalCode.toUpperCase().startsWith(z.toUpperCase()));
  if (inServiceArea === false) reasons.push(`Hors zone d'intervention (${postalCode})`);

  let urgencyReason: string | null = null;
  const start = byRole(fields, answers, "start_date");
  if (start && config.urgent_within_days !== null) {
    const days = Math.ceil((Date.parse(start + "T00:00:00Z") - Date.parse(now.toISOString().slice(0, 10) + "T00:00:00Z")) / 864e5);
    if (days < 0) reasons.push("Date de démarrage déjà passée");
    else if (days <= config.urgent_within_days) urgencyReason = days === 0 ? "Démarrage souhaité aujourd'hui" : `Démarrage souhaité sous ${days} jour${days > 1 ? "s" : ""}`;
  }
  const kw = config.urgent_keywords.find((k) => containsWord(description, k));
  if (!urgencyReason && kw) urgencyReason = `Mention « ${kw} »`;

  let visitReason: string | null = null;
  if (service?.requires_visit) visitReason = `Prestation « ${service.name} »`;
  else visitReason = config.visit_rules.find((r) => evaluateAll(r.conditions, answers))?.label ?? null;
  const requiresVisit = visitOverride ?? visitReason !== null;

  if (hasDuplicate) reasons.push("Doublon potentiel");

  const blocked = !service || inServiceArea === false;
  const status = missing.length ? "missing_info" : blocked ? "new" : requiresVisit ? "visit_to_schedule" : "qualified";
  return {
    status, completeness, missing, serviceId: service?.id ?? null, postalCode, inServiceArea,
    isUrgent: urgencyReason !== null, urgencyReason, requiresVisit, visitReason: requiresVisit ? visitReason : null,
    needsReview: reasons.length > 0, reviewReasons: reasons,
  };
}

export interface DuplicateProbe {
  id: string; email: string | null; phone: string | null; company: string | null; postal: string | null; serviceId: string | null;
}
export const normalizeCompany = (s: string | null) =>
  s ? fold(s).replace(/\b(sarl|sas|sasu|eurl|sa|sci)\b/g, "").replace(/[^a-z0-9]/g, "") || null : null;

/** Même interlocuteur (ou même société au même endroit) et prestations compatibles. */
export function findDuplicate(req: Omit<DuplicateProbe, "id">, candidates: DuplicateProbe[]): string | null {
  const same = (a: string | null, b: string | null) => a !== null && a === b;
  const hit = candidates.find((c) => {
    const who = same(req.email, c.email) || same(req.phone, c.phone) || (same(req.company, c.company) && same(req.postal, c.postal));
    const what = !req.serviceId || !c.serviceId || req.serviceId === c.serviceId;
    const where = !req.postal || !c.postal || req.postal === c.postal;
    return who && what && where;
  });
  return hit?.id ?? null;
}
