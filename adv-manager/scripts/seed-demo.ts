/**
 * Démonstration NetPro77. Toutes les données sont FICTIVES : prospects, zones, tarifs et règles.
 * Relançable : l'organisation de démonstration est supprimée puis recréée. Aucun email ne part.
 *   npm run seed
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Answers } from "@/core/types";
import { SECTORS } from "@/sectors";
import { tick } from "@/server/automation";
import { freeSlots } from "@/server/calendar";
import { parseOrg } from "@/server/context";
import { ingestEmail } from "@/server/email/ingest";
import { env } from "@/server/env";
import { removeFiles } from "@/server/files";
import { deliverQuote, draftQuote } from "@/server/quotes";
import { createRequest, requalify } from "@/server/requests";
import { adminClient, check, must } from "@/server/supabase";

const SLUG = "netpro77-demo";
const { DEMO_LOGIN_EMAIL: email, DEMO_LOGIN_PASSWORD: password, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env();
if (!email || !password) throw new Error("Définissez DEMO_LOGIN_EMAIL et DEMO_LOGIN_PASSWORD.");
const admin = adminClient();
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const inDays = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

// ── Remise à zéro : uniquement une organisation marquée « démonstration » ──
const old = (await admin.from("organizations").select("id, is_demo").eq("slug", SLUG).maybeSingle()).data;
if (old) {
  if (!old.is_demo) throw new Error(`L'organisation ${SLUG} n'est pas une démonstration : rien n'a été supprimé.`);
  await removeFiles(must(await admin.from("attachments").select("storage_path").eq("org_id", old.id)).map((a) => a.storage_path));
  check(await admin.from("organizations").delete().eq("id", old.id));
}
const known = (await admin.from("users").select("id").eq("email", email.toLowerCase()).maybeSingle()).data;
const account = { email, password, email_confirm: true, user_metadata: { full_name: "Compte de démonstration" } };
const auth = known ? await admin.auth.admin.updateUserById(known.id, { password }) : await admin.auth.admin.createUser(account);
if (auth.error) throw auth.error;
const user = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const login = await user.auth.signInWithPassword({ email, password });
if (login.error) throw login.error;

// ── Organisation ──
const template = structuredClone(SECTORS.cleaning.template);
template.settings = {
  legal_name: "NetPro77 (démonstration)", address: "Adresse fictive, 77000 Melun", quote_terms: "Document de démonstration, sans valeur contractuelle. Tarifs fictifs.",
  notification_email: "equipe@demo-netpro77.invalid", reply_to: "devis@demo-netpro77.invalid", ai_enabled: false,
};
const orgId = must(await user.rpc("provision_organization", { p_name: "NetPro77", p_slug: SLUG, p_template: template as never }));
const org = parseOrg(must(await admin.from("organizations").update({
  is_demo: true,
  qualification: { ...template.qualification, zones: ["77", "91", "94"], visit_rules: [{ label: "surface supérieure à 500 m²", conditions: [{ field: "surface", op: "gt", value: 500 }] }] },
}).eq("id", orgId).select("*").single()));
check(await admin.from("services").update({ requires_visit: true }).eq("org_id", orgId).eq("key", "end_of_works"));
const services = new Map(must(await admin.from("services").select("id, key").eq("org_id", orgId)).map((s) => [s.key, s.id]));
const formId = must(await admin.from("forms").select("id").eq("org_id", orgId).eq("is_default", true).single()).id;

// ── Tarifs fictifs ──
const month = (occurrences: number) => ({ occurrences, period: "month" as const });
const frequencies = { once: { occurrences: 1, period: "once" }, daily: month(21.67), three_weekly: month(13), twice_weekly: month(8.67), weekly: month(4.33), biweekly: month(2.17), monthly: month(1) };
const rule = { org_id: orgId, is_demo: true, vat_rate: 20, quantity_field: "surface", unit_label: "m²" };
const recurring = { frequency_field: "frequency", frequencies };
check(await user.from("pricing_rules").insert([
  { ...rule, ...recurring, service_id: services.get("office_cleaning")!, name: "Bureaux (tarif fictif)", billing_model: "hourly", unit_price_cents: 3000, units_per_hour: 200, travel_fee_cents: 500, minimum_cents: 4500, discounts: [{ min_occurrences: 8, percent: 5 }, { min_occurrences: 20, percent: 10 }] },
  { ...rule, ...recurring, service_id: services.get("common_areas")!, name: "Parties communes (tarif fictif)", billing_model: "hourly", unit_price_cents: 2900, units_per_hour: 180, travel_fee_cents: 500, minimum_cents: 4000 },
  { ...rule, ...recurring, service_id: services.get("window_cleaning")!, name: "Vitres (tarif fictif)", billing_model: "per_unit", unit_price_cents: 250, minimum_cents: 9000, travel_fee_cents: 1500 },
  { ...rule, service_id: services.get("end_of_works")!, name: "Fin de chantier (tarif fictif)", billing_model: "per_unit", unit_price_cents: 600, coefficient: 1.1, minimum_cents: 25000, travel_fee_cents: 3000 },
] as never, { defaultToNull: false }));

// ── Automatisations : simulation uniquement, verrouillée par la base ──
for (const [key, approval_required] of [["request_confirmation", false], ["missing_info", true], ["quote_followup", false], ["appointment_confirmation", false], ["untreated_alert", false]] as const) {
  check(await user.from("workflows").update({ enabled: true, mode: "simulation", approval_required }).eq("org_id", orgId).eq("key", key));
}

// ── Demandes fictives ──
const request = async (days: number, answers: Answers) => {
  const { request: r } = await createRequest(admin, org, { formId, source: "form", answers });
  // Date fictive : répartit l'activité de démonstration sur les dernières semaines.
  check(await admin.from("quote_requests").update({ created_at: ago(days), status_changed_at: ago(days) }).eq("id", r.id));
  check(await admin.from("activity_logs").update({ created_at: ago(days) }).eq("entity_id", r.id));
  return r.id;
};
const who = (contact_name: string, company_name: string, n: number) => ({ contact_name, company_name, contact_email: `${contact_name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, ".")}@exemple-${n}.invalid`, contact_phone: `06 39 98 ${String(n).padStart(2, "0")} 00` });
const send = async (requestId: string) => {
  const id = await draftQuote(user, org, requestId, "calculated");
  must(await user.from("quotes").update({ status: "approved" }).eq("id", id).select("id").single());
  must(await user.from("quotes").update({ status: "sent" }).eq("id", id).select("id").single());
  await deliverQuote(user, org, id);
  return id;
};
const decide = async (id: string, status: "accepted" | "refused", decision_note: string) => must(await admin.from("quotes").update({ status, decision_source: "link", decision_note }).eq("id", id).select("id").single());

await request(0.1, { ...who("Alice Exemple", "Cabinet Fictif Alpha", 1), service: "office_cleaning", premises_type: "office", surface: 180, frequency: "twice_weekly", address: "1 rue de la Démonstration", postal_code: "77000", start_date: inDays(30), description: "Bureaux sur un seul niveau, passage souhaité après 18 h." });
await request(0.3, { ...who("Bruno Exemple", "Syndic Fictif Bêta", 2), service: "common_areas", premises_type: "building", floors: 5, frequency: "weekly", address: "2 avenue du Test", postal_code: "77100", description: "Entretien des parties communes, surface à vérifier." });
await request(0.6, { ...who("Léa Exemple", "Studio Fictif Lambda", 12), service: "office_cleaning", premises_type: "office", surface: 90, frequency: "biweekly", address: "12 rue du Gabarit", postal_code: "59000", description: "Petit bureau partagé." });
await request(1, { ...who("Chloé Exemple", "Boutique Fictive Gamma", 3), service: "window_cleaning", premises_type: "shop", surface: 45, frequency: "monthly", address: "3 place du Modèle", postal_code: "77300", start_date: inDays(3), description: "Vitrine à nettoyer en urgence avant une ouverture." });

const visitAsk = await request(2, { ...who("David Exemple", "Chantier Fictif Delta", 4), service: "end_of_works", premises_type: "office", surface: 320, address: "4 rue du Prototype", postal_code: "94000", start_date: inDays(20) });
const visitBooked = await request(4, { ...who("Emma Exemple", "Entrepôt Fictif Epsilon", 5), service: "office_cleaning", premises_type: "warehouse", surface: 1200, frequency: "daily", address: "5 zone de Démonstration", postal_code: "91000" });
const visited = await request(9, { ...who("Farid Exemple", "Clinique Fictive Zêta", 6), service: "end_of_works", premises_type: "medical", surface: 250, address: "6 rue de l'Échantillon", postal_code: "77200" });
const contact = async (id: string) => must(await admin.from("quote_requests").select("contact_id").eq("id", id).single()).contact_id;
const { slots } = await freeSlots(admin, org);
check(await user.from("appointments").insert({ org_id: orgId, request_id: visitAsk, contact_id: await contact(visitAsk), proposed_slots: slots.slice(2, 6) as never, location: "4 rue du Prototype, 94000" }));
check(await user.from("appointments").insert({ org_id: orgId, request_id: visitBooked, contact_id: await contact(visitBooked), status: "confirmed", starts_at: slots[9].start, ends_at: slots[9].end, location: "5 zone de Démonstration, 91000" }));
const past = new Date(Math.floor(Date.now() / 3600_000) * 3600_000 - 3 * 864e5);
const summary = "Surface mesurée sur place : 280 m². Poussières de plâtre sur l'ensemble des sols, accès par ascenseur.";
const visitId = must(await user.from("appointments").insert({ org_id: orgId, request_id: visited, contact_id: await contact(visited), status: "confirmed", starts_at: past.toISOString(), ends_at: new Date(past.getTime() + 3600_000).toISOString(), location: "6 rue de l'Échantillon, 77200" }).select("id").single()).id;
check(await user.from("appointments").update({ status: "done", report: { summary, answers: { surface: 280 }, completed_at: new Date(past.getTime() + 7200_000).toISOString() } }).eq("id", visitId));
const before = must(await admin.from("quote_requests").select("answers").eq("id", visited).single()).answers as Answers;
await requalify(user, org, visited, { answers: { ...before, surface: 280 } });
await draftQuote(user, org, visited, "calculated");

const sent = await send(await request(6, { ...who("Gaëlle Exemple", "Agence Fictive Êta", 7), service: "office_cleaning", premises_type: "office", surface: 320, frequency: "three_weekly", address: "7 rue de l'Essai", postal_code: "77000" }));
const awaiting = await request(8, { ...who("Hugo Exemple", "Atelier Fictif Thêta", 8), service: "office_cleaning", premises_type: "office", surface: 140, frequency: "weekly", address: "8 rue de la Maquette", postal_code: "77500" });
const followed = await send(awaiting);
const accepted = await send(await request(15, { ...who("Inès Exemple", "École Fictive Iota", 9), service: "window_cleaning", premises_type: "other", surface: 160, frequency: "monthly", address: "9 rue du Spécimen", postal_code: "77400" }));
await decide(accepted, "accepted", "Par Inès Exemple");
check(await user.from("quotes").update({ contract_end_date: inDays(300) }).eq("id", accepted));
await decide(await send(await request(18, { ...who("Jules Exemple", "Garage Fictif Kappa", 10), service: "office_cleaning", premises_type: "warehouse", surface: 400, frequency: "weekly", address: "10 rue de l'Exemple", postal_code: "77600" })), "refused", "Budget dépassé");

// ── Relance simulée, puis emails entrants fictifs ──
await tick(orgId);
check(await admin.from("workflow_runs").update({ scheduled_for: new Date().toISOString() }).eq("org_id", orgId).eq("quote_id", followed).eq("attempt", 1));
await tick(orgId);
const mail = (n: number, name: string, from: string, subject: string, body: string) => ingestEmail(admin, org, { provider: "simulation", id: `demo-${n}`, threadId: `demo-${n}`, rfcMessageId: null, references: [], from: { name, email: from }, to: "devis@demo-netpro77.invalid", subject, body, receivedAt: new Date().toISOString(), attachments: [] });
const outcomes = [
  await mail(1, "Karim Exemple", "karim@exemple-11.invalid", "Demande de devis nettoyage de bureaux", "Bonjour,\n\nNous cherchons une société pour le nettoyage de bureaux de 260 m² à 77185 Lognes, 2 fois par semaine.\nPouvez-vous nous envoyer un devis ?\n\nKarim Exemple\n06 39 98 11 00"),
  await mail(2, "Gaëlle Exemple", must(await admin.from("quotes").select("contacts(email)").eq("id", sent).single()).contacts!.email!, "Re: Votre devis", "Bonjour,\n\nNous acceptons votre devis, bon pour accord.\n\nGaëlle Exemple"),
  await mail(3, "Lettre fictive", "infos@lettre.invalid", "Newsletter de décembre", "Découvrez nos promotions du mois. Pour vous désabonner, cliquez ici."),
];
await tick(orgId);
// Une demande d'informations arrive à échéance : elle attend une validation humaine.
check(await admin.from("workflow_runs").update({ scheduled_for: new Date().toISOString() }).eq("org_id", orgId).eq("workflow_key", "missing_info").eq("attempt", 1));
await tick(orgId);

const count = must(await admin.from("quote_requests").select("status, reference, needs_review").eq("org_id", orgId).order("reference"));
console.table(count);
console.log("Emails entrants :", outcomes.map((o) => o.outcome).join(", "));
console.log(`Démonstration prête : ${env().APP_URL}/app/${SLUG}`);
