import type { Answers, AnswerValue, Condition } from "./types";

export function isFilled(v: AnswerValue | undefined): boolean {
  if (v === undefined || v === null) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "number") return Number.isFinite(v);
  return v.trim() !== "";
}

const asNumber = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

export function evaluate(c: Condition, answers: Answers): boolean {
  const v = answers[c.field];
  if (c.op === "filled") return isFilled(v);
  if (c.op === "empty") return !isFilled(v);
  // Une réponse absente ne vérifie aucune comparaison : on ne déduit rien d'un vide.
  if (!isFilled(v)) return false;
  const actual = Array.isArray(v) ? v : [String(v)];
  const expected = Array.isArray(c.value) ? c.value : [String(c.value ?? "")];
  switch (c.op) {
    case "eq": case "in": return actual.some((a) => expected.includes(a));
    case "neq": case "not_in": return !actual.some((a) => expected.includes(a));
    case "contains": return actual.some((a) => a.toLowerCase().includes(expected[0].toLowerCase()));
    case "gt": return asNumber(v) > asNumber(c.value);
    case "gte": return asNumber(v) >= asNumber(c.value);
    case "lt": return asNumber(v) < asNumber(c.value);
    case "lte": return asNumber(v) <= asNumber(c.value);
  }
}

export const evaluateAll = (conditions: Condition[], answers: Answers) => conditions.every((c) => evaluate(c, answers));
