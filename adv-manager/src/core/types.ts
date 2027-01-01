import { z } from "zod";

export const answerValue = z.union([z.string(), z.number(), z.array(z.string()), z.null()]);
export type AnswerValue = z.infer<typeof answerValue>;
export type Answers = Record<string, AnswerValue | undefined>;

export const OPERATORS = ["eq", "neq", "in", "not_in", "gt", "gte", "lt", "lte", "contains", "filled", "empty"] as const;
export const conditionSchema = z.object({
  field: z.string().min(1),
  op: z.enum(OPERATORS),
  value: z.union([z.string(), z.number(), z.array(z.string())]).optional(),
});
export type Condition = z.infer<typeof conditionSchema>;

export const FIELD_TYPES = ["text", "textarea", "email", "tel", "number", "select", "multiselect", "date", "files"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const FIELD_ROLES = [
  "contact_name", "contact_email", "contact_phone", "company_name", "address",
  "postal_code", "service", "frequency", "start_date", "description",
] as const;
export type FieldRole = (typeof FIELD_ROLES)[number];

export const optionSchema = z.object({ value: z.string().min(1).max(80), label: z.string().min(1).max(160) });
export type FieldOption = z.infer<typeof optionSchema>;

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  role?: FieldRole | null;
  step: number;
  required: boolean;
  help?: string;
  unit?: string;
  options: FieldOption[];
  visible_if: Condition[];
}

export interface ServiceDef {
  id: string;
  key: string;
  name: string;
  keywords: string[];
  requires_visit: boolean;
  active: boolean;
}

export const qualificationSchema = z.object({
  /** Clés des champs indispensables pour chiffrer, même s'ils sont facultatifs dans le formulaire. */
  required_fields: z.array(z.string()).default([]),
  /** Préfixes de code postal desservis. Vide : la zone n'est pas évaluée. */
  zones: z.array(z.string().regex(/^[0-9A-Za-z]{1,10}$/)).default([]),
  urgent_within_days: z.number().int().min(0).max(365).nullable().default(null),
  urgent_keywords: z.array(z.string().min(2)).default([]),
  /** Une visite est nécessaire dès qu'une des règles est entièrement vérifiée. */
  visit_rules: z.array(z.object({ label: z.string(), conditions: z.array(conditionSchema).min(1) })).default([]),
});
export type QualificationConfig = z.infer<typeof qualificationSchema>;

export const settingsSchema = z.object({
  notification_email: z.string().default(""),
  reply_to: z.string().default(""),
  legal_name: z.string().default(""),
  address: z.string().default(""),
  phone: z.string().default(""),
  siret: z.string().default(""),
  vat_number: z.string().default(""),
  quote_terms: z.string().default(""),
  quote_validity_days: z.number().int().min(1).max(365).default(30),
  ai_enabled: z.boolean().default(true),
  calcom_url: z.string().default(""),
  visits: z.object({
    duration_minutes: z.number().int().min(15).max(480).default(60),
    weekdays: z.array(z.number().int().min(1).max(7)).default([1, 2, 3, 4, 5]),
    start: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
    end: z.string().regex(/^\d{2}:\d{2}$/).default("17:00"),
    notice_hours: z.number().int().min(0).max(720).default(48),
  }).prefault({}),
});
export type OrgSettings = z.infer<typeof settingsSchema>;

export const REQUEST_STATUSES = [
  "new", "missing_info", "qualified", "visit_to_schedule", "quote_to_prepare",
  "quote_sent", "awaiting_reply", "accepted", "refused",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type QuoteStatus = "draft" | "approved" | "sent" | "accepted" | "refused" | "expired";
