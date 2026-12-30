import { containsWord } from "./qualification";
import { isEmail, normalizeEmail, validateAnswers } from "./form";
import type { Answers, AnswerValue, FieldDef } from "./types";

export const CLASSIFICATIONS = ["quote_request", "quote_reply", "modification", "acceptance", "refusal", "other"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];
export const CLASSIFICATION_LABELS: Record<Classification, string> = {
  quote_request: "Demande de devis", quote_reply: "Réponse à un devis", modification: "Demande de modification",
  acceptance: "Acceptation", refusal: "Refus", other: "Autre",
};
export interface ExtractedField { field: string; value: AnswerValue; evidence: string }
export interface Analysis { classification: Classification; confidence: number; fields: ExtractedField[]; analyzer: "openai" | "simulation" }

const squash = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Barrière anti-invention : ne garde que les valeurs dont la citation figure dans la source, dont le type est
 * valide, et dont le contenu se retrouve dans la citation. Écarte aussi tout champ inconnu du formulaire.
 */
export function verifyExtraction(source: string, fields: FieldDef[], extracted: ExtractedField[]): ExtractedField[] {
  const text = squash(source);
  const out: ExtractedField[] = [];
  for (const e of extracted) {
    const def = fields.find((f) => f.key === e.field);
    const quote = squash(e.evidence ?? "");
    if (!def || def.type === "files" || quote.length < 2 || !text.includes(quote) || out.some((o) => o.field === e.field)) continue;
    const { answers } = validateAnswers([{ ...def, visible_if: [], required: false }], { [def.key]: e.value }, { enforceRequired: false });
    const value = answers[def.key];
    if (value === undefined || !supported(def, value, quote)) continue;
    out.push({ field: def.key, value, evidence: e.evidence.trim().slice(0, 300) });
  }
  return out;
}

function supported(def: FieldDef, value: AnswerValue, quote: string): boolean {
  const digits = (s: string) => s.replace(/\D/g, "");
  switch (def.type) {
    case "number": {
      const numbers = quote.replace(/(\d)[\s\u00a0\u202f.](?=\d{3}(\D|$))/g, "$1").match(/\d+(?:[.,]\d+)?/g) ?? [];
      return numbers.some((n) => Number(n.replace(",", ".")) === value);
    }
    case "tel": return digits(quote).includes(digits(String(value)).slice(-9));
    case "email": return quote.includes(String(value));
    case "date": return /\d/.test(quote);
    case "text": case "textarea": return quote.includes(squash(String(value)));
    default: return true; // choix : la citation justifie l'interprétation, l'option existe forcément
  }
}

const FREQUENT_PATTERNS: [RegExp, string[]][] = [
  [/tous les jours|chaque jour|quotidien\w*/i, ["daily", "quotidien"]],
  [/(?:deux|2)\s*fois\s*par\s*semaine/i, ["twice_weekly"]],
  [/(?:trois|3)\s*fois\s*par\s*semaine/i, ["three_weekly"]],
  [/(?:une|1)\s*fois\s*par\s*semaine|chaque semaine|toutes les semaines|hebdomadaire/i, ["weekly", "hebdomadaire"]],
  [/(?:une|1)\s*fois\s*par\s*mois|chaque mois|tous les mois|mensuel\w*/i, ["monthly", "mensuel"]],
  [/ponctuel\w*|une seule fois/i, ["once", "one_off", "ponctuel"]],
];

/** Analyseur sans IA : motifs explicites uniquement. Sert de mode simulation et de repli. */
export function heuristicAnalysis(input: { subject: string; body: string; fields: FieldDef[]; inQuoteThread: boolean }): Analysis {
  const text = `${input.subject}\n${input.body}`;
  const has = (...words: string[]) => words.some((w) => containsWord(text, w));
  let classification: Classification = "other";
  let confidence = 0.9;
  const refusal = has("ne donnerons pas suite", "ne donne pas suite", "déclinons", "refusons", "refuse", "avons choisi un autre", "pas intéressé", "pas intéressés");
  const acceptance = has("bon pour accord", "acceptons", "j'accepte", "nous validons", "je valide", "d'accord pour le devis", "devis accepté");
  const modification = has("modifier", "modification", "ajouter", "changer", "revoir", "réduire", "remise", "négocier");
  if (input.inQuoteThread) {
    const n = [refusal, acceptance, modification].filter(Boolean).length;
    classification = n > 1 ? "quote_reply" : refusal ? "refusal" : acceptance ? "acceptance" : modification ? "modification" : "quote_reply";
    confidence = n > 1 ? 0.4 : n === 1 ? 0.85 : 0.7;
  } else if (has("devis", "tarif", "tarifs", "chiffrage", "estimation", "proposition commerciale")) {
    classification = "quote_request";
    const spam = has("newsletter", "se désabonner", "désinscrire", "notre offre", "référencement", "facture");
    confidence = spam ? 0.45 : 0.85;
  }

  const found: ExtractedField[] = [];
  const add = (f: FieldDef, value: AnswerValue, evidence: string) => found.push({ field: f.key, value, evidence });
  for (const f of input.fields) {
    if (f.type === "email") {
      const m = input.body.match(/[^\s@<>"',;()]+@[^\s@<>"',;()]+\.[A-Za-z]{2,}/);
      if (m && isEmail(normalizeEmail(m[0]))) add(f, m[0], m[0]);
    } else if (f.type === "tel") {
      const m = input.body.match(/(?:\+33|0)[\s.]?[1-9](?:[\s.-]?\d{2}){4}/);
      if (m) add(f, m[0], m[0]);
    } else if (f.type === "number" && f.unit) {
      const unit = f.unit.replace("²", "(?:²|2)").replace("³", "(?:³|3)");
      const all = [...input.body.matchAll(new RegExp(`(\\d{1,3}(?:[\\s\\u00a0\\u202f.]\\d{3})+|\\d+(?:,\\d+)?)\\s*${unit}(?![a-z0-9])`, "gi"))];
      if (all.length === 1) add(f, Number(all[0][1].replace(/[\s\u00a0\u202f.]/g, "").replace(",", ".")), all[0][0]);
    } else if (f.role === "postal_code") {
      const all = [...new Set(input.body.match(/(?<!\d|\d\s)\d{5}(?!\d|\s*(?:m²|m2|€))/g) ?? [])];
      if (all.length === 1) add(f, all[0], all[0]);
    } else if (f.role === "frequency") {
      const hits = FREQUENT_PATTERNS.flatMap(([re, keys]) => {
        const m = input.body.match(re), o = f.options.find((x) => keys.includes(x.value));
        return m && o ? [{ o, m: m[0] }] : [];
      });
      if (hits.length === 1) add(f, hits[0].o.value, hits[0].m);
    } else if (f.type === "select") {
      const hits = f.options.filter((o) => containsWord(input.body, o.label));
      if (hits.length === 1) {
        const i = input.body.toLowerCase().indexOf(hits[0].label.toLowerCase());
        if (i >= 0) add(f, hits[0].value, input.body.slice(i, i + hits[0].label.length));
      }
    }
  }
  return { classification, confidence, fields: verifyExtraction(text, input.fields, found), analyzer: "simulation" };
}

export const toAnswers = (fields: ExtractedField[]): Answers => Object.fromEntries(fields.map((f) => [f.field, f.value]));

/** Retire l'historique cité pour n'analyser que le nouveau contenu du message. */
export function stripQuotedText(body: string): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const cut = lines.findIndex((l) => /^(Le .{5,120} a écrit\s*:|On .{5,120} wrote:|-{2,}\s*(Message d'origine|Original Message|Message transféré)|De\s*:\s.+@|From\s*:\s.+@)/i.test(l.trim()));
  return (cut > 0 ? lines.slice(0, cut) : lines).filter((l) => !l.trimStart().startsWith(">")).join("\n").trim();
}
