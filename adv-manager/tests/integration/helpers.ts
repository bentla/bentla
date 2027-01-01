import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Answers } from "@/core/types";
import { SECTORS } from "@/sectors";
import { parseOrg, type Org } from "@/server/context";
import { createRequest } from "@/server/requests";
import { adminClient, check, must, type Db } from "@/server/supabase";

export const admin = adminClient();
export const anon = () => createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
const users: string[] = [], orgs: string[] = [];

export async function newUser(): Promise<{ id: string; email: string; db: Db }> {
  const email = `test-${crypto.randomUUID()}@exemple.invalid`, password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Test" } });
  if (error) throw error;
  users.push(data.user.id);
  const db = anon();
  const login = await db.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return { id: data.user.id, email, db };
}
export async function newOrg(db: Db, patch: object = {}): Promise<Org> {
  const template = structuredClone(SECTORS.cleaning.template);
  template.settings = { notification_email: "alerte@exemple.invalid", ai_enabled: false };
  const id = must(await db.rpc("provision_organization", { p_name: "Test", p_slug: `test-${crypto.randomUUID().slice(0, 12)}`, p_template: template as never }));
  orgs.push(id);
  return parseOrg(must(await admin.from("organizations").update({ qualification: { ...template.qualification, zones: ["77"] }, ...patch }).eq("id", id).select("*").single()));
}
export async function addRule(org: Org, patch: object = {}) {
  const service = must(await admin.from("services").select("id").eq("org_id", org.id).eq("key", "office_cleaning").single());
  check(await admin.from("pricing_rules").insert({
    org_id: org.id, service_id: service.id, name: "Test", billing_model: "per_unit", unit_price_cents: 100, quantity_field: "surface", vat_rate: 20,
    frequency_field: "frequency", frequencies: { weekly: { occurrences: 4, period: "month" }, once: { occurrences: 1, period: "once" } }, ...patch,
  }));
}
export const answers = (over: Answers = {}): Answers => ({
  service: "office_cleaning", premises_type: "office", surface: 250, frequency: "weekly", address: "1 rue du Test", postal_code: "77000",
  contact_name: "Paul Test", contact_email: `p-${crypto.randomUUID()}@exemple.invalid`, ...over,
});
export async function newRequest(org: Org, over: Answers = {}, source: "form" | "manual" = "form") {
  const formId = must(await admin.from("forms").select("id").eq("org_id", org.id).eq("is_default", true).single()).id;
  return (await createRequest(admin, org, { formId, source, answers: answers(over) })).request;
}
export async function cleanup() {
  if (orgs.length) await admin.from("organizations").delete().in("id", orgs);
  for (const u of users) await admin.auth.admin.deleteUser(u);
}
