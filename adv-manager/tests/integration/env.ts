import { existsSync } from "node:fs";
// Les tests visent uniquement la base locale : ils créent et suppriment des organisations.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.SUPABASE_URL ?? "")) throw new Error("Les tests d'intégration exigent une base Supabase locale (npm run db:start).");
Object.assign(process.env, { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", MICROSOFT_CLIENT_ID: "test-client", MICROSOFT_CLIENT_SECRET: "test-secret", RESEND_API_KEY: "", N8N_EVENTS_URL: "", OPENAI_API_KEY: "", RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.from("secret-de-test-local").toString("base64") });
