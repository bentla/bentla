import "server-only";
import { z } from "zod";

const optional = z.string().optional().transform((v) => v || undefined);
const schema = z.object({
  APP_URL: z.url().transform((v) => v.replace(/\/$/, "")),
  APP_SECRET: z.string().min(32, "APP_SECRET doit contenir au moins 32 caractères"),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  SIGNUP_ENABLED: z.string().optional().transform((v) => v === "true"),
  DEMO_LOGIN_EMAIL: optional, DEMO_LOGIN_PASSWORD: optional,
  AUTOMATION_TOKEN: optional, N8N_EVENTS_URL: optional, N8N_EVENTS_TOKEN: optional,
  RESEND_API_KEY: optional, EMAIL_FROM: optional, RESEND_WEBHOOK_SECRET: optional,
  OPENAI_API_KEY: optional, OPENAI_MODEL: z.string().optional().transform((v) => v || "gpt-5.4-mini"),
  GOOGLE_CLIENT_ID: optional, GOOGLE_CLIENT_SECRET: optional,
  MICROSOFT_CLIENT_ID: optional, MICROSOFT_CLIENT_SECRET: optional,
  TURNSTILE_SITE_KEY: optional, TURNSTILE_SECRET_KEY: optional,
});
let cached: z.infer<typeof schema> | undefined;
/** Lecture paresseuse : `next build` n'a pas besoin des secrets. */
export function env() {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) throw new Error("Configuration invalide : " + r.error.issues.map((i) => `${i.path.join(".")} (${i.message})`).join(", "));
  return (cached = r.data);
}
