import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Org } from "@/server/context";
import { sha256 } from "@/server/crypto";
import { must } from "@/server/supabase";
import { addRule, admin, anon, cleanup, newOrg, newRequest, newUser } from "./helpers";

type U = Awaited<ReturnType<typeof newUser>>;
let a: U, b: U, viewer: U, member: U, orgA: Org, orgB: Org;
beforeAll(async () => {
  [a, b, viewer, member] = await Promise.all([newUser(), newUser(), newUser(), newUser()]);
  [orgA, orgB] = await Promise.all([newOrg(a.db), newOrg(b.db)]);
  await Promise.all([addRule(orgA), newRequest(orgA)]);
  must(await admin.from("memberships").insert([{ org_id: orgA.id, user_id: viewer.id, role: "viewer" }, { org_id: orgA.id, user_id: member.id, role: "member" }]).select());
});
afterAll(cleanup);

const TABLES = ["organizations", "memberships", "invitations", "companies", "contacts", "services", "pricing_rules", "forms", "form_fields", "quote_requests", "quotes", "quote_items", "quote_versions", "appointments", "integration_connections", "integration_secrets", "email_templates", "workflows", "workflow_runs", "email_threads", "email_messages", "attachments", "activity_logs", "org_counters", "rate_limits"] as const;

describe("isolation des organisations", () => {
  it.each(TABLES)("%s : aucune ligne d'une autre organisation, rien sans compte", async (t) => {
    const col = t === "organizations" ? "id" : "org_id";
    const other = await b.db.from(t).select("*").limit(500);
    const rows = (other.data ?? []) as unknown as Record<string, unknown>[];
    expect(rows.filter((r) => r[col] === orgA.id)).toEqual([]);
    expect((await anon().from(t).select("*").limit(1)).data ?? []).toEqual([]);
  });
  it("interdit d'écrire dans une autre organisation", async () => {
    expect((await b.db.from("contacts").insert({ org_id: orgA.id, name: "Intrus" })).error?.code).toBe("42501");
    expect((await b.db.from("quote_requests").update({ status: "refused" }).eq("org_id", orgA.id).select()).data).toEqual([]);
    expect((await b.db.from("organizations").update({ name: "Piraté" }).eq("id", orgA.id).select("id")).data).toEqual([]);
    for (const [fn, args] of [["save_quote", { p_org: orgA.id, p_quote: null, p_data: {}, p_items: [] }], ["log_activity", { p_org: orgA.id, p_action: "x", p_type: "x", p_id: orgA.id }]] as const) expect((await b.db.rpc(fn, args as never)).error).not.toBeNull();
  });
  it("interdit de relier des données de deux organisations", async () => {
    const r = await newRequest(orgA);
    expect((await b.db.from("quotes").insert({ org_id: orgB.id, request_id: r.id })).error?.code).toBe("23503");
  });
  it("ne divulgue pas les indicateurs d'une autre organisation", async () => {
    const { data } = await b.db.rpc("dashboard_kpis", { p_org: orgA.id, p_from: "2000-01-01", p_to: "2100-01-01" });
    expect(JSON.stringify(data)).not.toMatch(/"(received|requests)":\s*[1-9]/);
  });
  it("réserve les fonctions internes au serveur", async () => {
    for (const db of [a.db, anon()]) {
      expect((await db.rpc("claim_workflow_runs", { p_org: orgA.id })).error).not.toBeNull();
      expect((await db.rpc("check_rate_limit", { p_key: "x", p_limit: 1, p_window_seconds: 60 })).error).not.toBeNull();
    }
  });
});

describe("rôles", () => {
  it("lecture seule : lit sans pouvoir écrire", async () => {
    expect((await viewer.db.from("quote_requests").select("id").eq("org_id", orgA.id)).data?.length).toBeGreaterThan(0);
    expect((await viewer.db.from("contacts").insert({ org_id: orgA.id, name: "x" })).error?.code).toBe("42501");
  });
  it("membre : ni tarifs, ni promotion de son propre rôle", async () => {
    expect((await member.db.from("pricing_rules").update({ unit_price_cents: 1 }).eq("org_id", orgA.id).select()).data).toEqual([]);
    expect((await member.db.from("memberships").update({ role: "owner" }).eq("user_id", member.id).select()).data).toEqual([]);
  });
  it("personne ne s'ajoute à une organisation ni ne lève le mode démonstration", async () => {
    expect((await b.db.from("memberships").insert({ org_id: orgA.id, user_id: b.id, role: "owner" })).error?.code).toBe("42501");
    expect((await a.db.from("organizations").update({ is_demo: true } as never).eq("id", orgA.id)).error?.code).toBe("42501");
  });
  it("conserve un propriétaire", async () => {
    expect((await a.db.from("memberships").delete().eq("org_id", orgA.id).eq("user_id", a.id)).error?.message).toMatch(/propriétaire/);
  });
  it("une invitation ne sert qu'à son destinataire, une seule fois", async () => {
    const guest = await newUser(), token = crypto.randomUUID();
    must(await a.db.from("invitations").insert({ org_id: orgA.id, email: guest.email, role: "member", token_hash: sha256(token), created_by: a.id }).select("id"));
    expect((await b.db.rpc("accept_invitation", { p_token_hash: sha256(token) })).error?.message).toMatch(/invalide/);
    expect((await guest.db.rpc("accept_invitation", { p_token_hash: sha256(token) })).data).toBe(orgA.slug);
    expect((await guest.db.rpc("accept_invitation", { p_token_hash: sha256(token) })).error).not.toBeNull();
  });
});

describe("mode démonstration", () => {
  it("la base interdit tout envoi réel", async () => {
    const u = await newUser(), demo = await newOrg(u.db, { is_demo: true });
    expect((await u.db.from("workflows").update({ enabled: true, mode: "live" }).eq("org_id", demo.id)).error?.message).toMatch(/démonstration/);
    expect((await admin.from("workflows").update({ enabled: true, mode: "live" }).eq("org_id", demo.id)).error?.message).toMatch(/démonstration/);
  });
});

it("limite le débit", async () => {
  const k = `test:${crypto.randomUUID()}`, hit = async () => (await admin.rpc("check_rate_limit", { p_key: k, p_limit: 2, p_window_seconds: 3600 })).data;
  expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
});
it("efface les données personnelles d'un contact", async () => {
  const r = await newRequest(orgA, { contact_name: "Nom À Effacer", contact_email: "efface@exemple.invalid", description: "Secret" });
  expect((await b.db.rpc("erase_contact", { p_contact: r.contact_id! })).error).not.toBeNull();
  expect((await a.db.rpc("erase_contact", { p_contact: r.contact_id! })).error).toBeNull();
  const [c, q] = [must(await admin.from("contacts").select("*").eq("id", r.contact_id!).single()), must(await admin.from("quote_requests").select("*").eq("id", r.id).single())];
  expect(JSON.stringify([c, q])).not.toMatch(/Effacer|efface@|Secret/);
});
