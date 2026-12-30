import { evaluateAll, isFilled } from "./conditions";
import type { Answers, AnswerValue, FieldDef, FieldRole } from "./types";

/** Champs visibles. Une réponse à un champ masqué est ignorée, y compris pour les champs qui en dépendent. */
export function visibleFields(fields: FieldDef[], answers: Answers): FieldDef[] {
  const known: Answers = {};
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const state = new Map<string, boolean | "pending">();
  const resolve = (f: FieldDef): boolean => {
    const s = state.get(f.key);
    if (s === "pending") return false; // dépendance circulaire
    if (s !== undefined) return s;
    state.set(f.key, "pending");
    for (const c of f.visible_if) {
      const dep = byKey.get(c.field);
      if (dep && resolve(dep)) known[dep.key] = answers[dep.key];
    }
    const visible = evaluateAll(f.visible_if, known);
    state.set(f.key, visible);
    return visible;
  };
  return fields.filter(resolve);
}

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[A-Za-z]{2,}$/;
export const normalizeEmail = (v: string) => v.trim().toLowerCase();
export const isEmail = (v: string) => v.length <= 254 && EMAIL.test(v);
/** Normalise un numéro français ; renvoie null si le format n'est pas plausible. */
export function normalizePhone(v: string): string | null {
  let d = v.replace(/[^\d+]/g, "");
  d = d.replace(/^00/, "+").replace(/^\+330?/, "0");
  return /^(0\d{9}|\+\d{8,15})$/.test(d) ? d : null;
}

export interface ValidationResult { answers: Answers; errors: Record<string, string> }

/** Valide et normalise des réponses. Ne conserve que les champs connus et visibles. */
export function validateAnswers(fields: FieldDef[], raw: Record<string, unknown>, opts: { enforceRequired: boolean }): ValidationResult {
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.type === "files") continue;
    const v = raw[f.key];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    const res = parseValue(f, v);
    if ("error" in res) errors[f.key] = res.error;
    else if (isFilled(res.value)) answers[f.key] = res.value;
  }
  const visible = new Set(visibleFields(fields, answers).map((f) => f.key));
  for (const f of fields) {
    if (!visible.has(f.key)) { delete answers[f.key]; delete errors[f.key]; }
    else if (opts.enforceRequired && f.required && f.type !== "files" && !isFilled(answers[f.key]) && !errors[f.key]) errors[f.key] = "Ce champ est obligatoire.";
  }
  return { answers, errors };
}

function parseValue(f: FieldDef, v: unknown): { value: AnswerValue } | { error: string } {
  if (f.type === "multiselect") {
    const list = (Array.isArray(v) ? v : [v]).map(String);
    return list.every((x) => f.options.some((o) => o.value === x)) ? { value: [...new Set(list)] } : { error: "Choix invalide." };
  }
  if (typeof v !== "string" && typeof v !== "number") return { error: "Valeur invalide." };
  const s = String(v).trim();
  switch (f.type) {
    case "number": {
      const n = Number(s.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
      return Number.isFinite(n) && n > 0 && n < 1e9 ? { value: n } : { error: "Indiquez un nombre supérieur à 0." };
    }
    case "email": return isEmail(normalizeEmail(s)) ? { value: normalizeEmail(s) } : { error: "Adresse email invalide." };
    case "tel": { const p = normalizePhone(s); return p ? { value: p } : { error: "Numéro de téléphone invalide." }; }
    case "date": return isIsoDate(s) ? { value: s } : { error: "Date invalide." };
    case "select": return f.options.some((o) => o.value === s) ? { value: s } : { error: "Choix invalide." };
    default: {
      if (s.length > (f.type === "textarea" ? 5000 : 300)) return { error: "Texte trop long." };
      if (f.role === "postal_code" && !/^[0-9A-Za-z -]{3,10}$/.test(s)) return { error: "Code postal invalide." };
      return { value: s };
    }
  }
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function byRole(fields: FieldDef[], answers: Answers, role: FieldRole): string | null {
  const f = fields.find((x) => x.role === role);
  const v = f ? answers[f.key] : undefined;
  return isFilled(v) ? (Array.isArray(v) ? v.join(", ") : String(v)) : null;
}

export function displayValue(f: FieldDef, v: AnswerValue | undefined): string {
  if (!isFilled(v)) return "—";
  const label = (x: string) => f.options.find((o) => o.value === x)?.label ?? x;
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (f.type === "date") return String(v).split("-").reverse().join("/");
  if (f.type === "number") return `${Number(v).toLocaleString("fr-FR")}${f.unit ? ` ${f.unit}` : ""}`;
  return label(String(v));
}
