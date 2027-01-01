import { afterAll, beforeAll, expect, it } from "vitest";
import { lineTotal, quoteTotals, type QuoteLine } from "@/core/pricing";
import type { Org } from "@/server/context";
import { quoteLink } from "@/server/links";
import { renderQuotePdf } from "@/server/pdf";
import { quoteFromToken } from "@/server/public";
import { deliverQuote, draftQuote } from "@/server/quotes";
import { must } from "@/server/supabase";
import { addRule, admin, cleanup, newOrg, newRequest, newUser } from "./helpers";

type U = Awaited<ReturnType<typeof newUser>>;
let owner: U, member: U, org: Org;
const set = (db: U["db"], id: string, status: string, extra = {}) => db.from("quotes").update({ status, ...extra }).eq("id", id).select("*").maybeSingle();
const status = async (id: string) => must(await admin.from("quote_requests").select("status").eq("id", id).single()).status;
beforeAll(async () => {
  [owner, member] = await Promise.all([newUser(), newUser()]);
  org = await newOrg(owner.db);
  must(await admin.from("memberships").insert({ org_id: org.id, user_id: member.id, role: "member" }).select());
  await addRule(org);
});
afterAll(cleanup);

it("chiffre avec les règles et suit tout le cycle de vie", async () => {
  const r = await newRequest(org);
  const id = await draftQuote(member.db, org, r.id, "calculated");
  const q = must(await member.db.from("quotes").select("*").eq("id", id).single());
  expect([q.subtotal_cents, q.vat_cents, q.total_cents]).toEqual([100000, 20000, 120000]);
  expect(await status(r.id)).toBe("quote_to_prepare");

  // Validation humaine : ni un membre, ni un traitement serveur.
  expect((await set(member.db, id, "approved")).error?.code).toBe("42501");
  expect((await set(admin, id, "approved")).error?.code).toBe("42501");
  expect((await set(owner.db, id, "sent")).error?.message).toMatch(/Transition/);
  expect((await set(owner.db, id, "approved")).data?.status).toBe("approved");
  expect((await admin.from("quote_items").update({ unit_price_cents: 1 }).eq("quote_id", id)).error?.message).toMatch(/verrouillé/);
  expect((await owner.db.from("quotes").update({ discount_percent: 50 }).eq("id", id)).error?.message).toMatch(/verrouillé/);
  expect((await set(admin, id, "sent")).error?.code).toBe("42501");
  expect((await set(owner.db, id, "sent")).data?.sent_at).toBeTruthy();
  expect(await status(r.id)).toBe("quote_sent");
  expect(await deliverQuote(owner.db, org, id)).toMatch(/simulé/);

  const token = (v: number) => quoteLink(id, v).split("/devis/")[1];
  expect((await quoteFromToken(token(1)))?.quote.id).toBe(id);
  expect(await quoteFromToken(token(1).slice(0, -2) + "xx")).toBeNull();

  // Révision : nouvelle version, l'ancien lien ne fonctionne plus, l'ancienne version est conservée.
  expect((await set(owner.db, id, "draft")).data?.version).toBe(2);
  expect(await quoteFromToken(token(1))).toBeNull();
  await set(owner.db, id, "approved"); await set(owner.db, id, "sent");
  expect(must(await owner.db.from("quote_versions").select("version").eq("quote_id", id)).length).toBe(2);
  expect((await owner.db.from("quotes").delete().eq("id", id)).error?.message).toMatch(/ne peut pas être supprimé/);
  expect((await set(admin, id, "accepted", { decision_source: "link" })).data?.decided_at).toBeTruthy();
  expect(await status(r.id)).toBe("accepted");
  expect((await set(owner.db, id, "refused")).error?.message).toMatch(/Transition/);
});
it("n'invente aucun prix sans donnée ni règle", async () => {
  await expect(draftQuote(member.db, org, (await newRequest(org, { surface: undefined })).id, "calculated")).rejects.toThrow(/Surface/);
  await expect(draftQuote(member.db, org, (await newRequest(org, { service: "deep_cleaning", frequency: undefined })).id, "calculated")).rejects.toThrow(/Aucune règle/);
  await expect(draftQuote(member.db, org, (await newRequest(org, { frequency: "daily" })).id, "calculated")).rejects.toThrow(/équivalence/);
});
it("bloque la validation d'une estimation sans visite", async () => {
  must(await admin.from("services").update({ requires_visit: true }).eq("org_id", org.id).eq("key", "office_cleaning").select());
  const id = await draftQuote(owner.db, org, (await newRequest(org)).id, "calculated");
  expect((await set(owner.db, id, "approved")).error?.message).toMatch(/estimation/);
  must(await admin.from("services").update({ requires_visit: false }).eq("org_id", org.id).eq("key", "office_cleaning").select());
});
it("calcule les mêmes totaux dans l'interface et en base", async () => {
  const id = await draftQuote(owner.db, org, (await newRequest(org)).id, "blank");
  let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 40; k++) {
    const lines: QuoteLine[] = Array.from({ length: 1 + rnd(6) }, () => ({ description: "x", quantity: (1 + rnd(99999)) / 1000, unit: "", unit_price_cents: rnd(100000), discount_percent: rnd(10001) / 100, vat_rate: [0, 5.5, 10, 20][rnd(4)] }));
    const discount = rnd(10001) / 100;
    must(await owner.db.rpc("save_quote", { p_org: org.id, p_quote: id, p_data: { discount_percent: discount }, p_items: lines as never }));
    const q = must(await owner.db.from("quotes").select("*, quote_items(line_total_cents, position)").eq("id", id).order("position", { referencedTable: "quote_items" }).single());
    expect(q.quote_items.map((i) => i.line_total_cents)).toEqual(lines.map(lineTotal));
    const t = quoteTotals(lines, discount);
    expect([q.subtotal_cents, q.discount_cents, q.vat_cents, q.total_cents]).toEqual([t.subtotal, t.discount, t.vat, t.total]);
  }
});
it("produit un PDF, même long ou avec des caractères inattendus", async () => {
  const id = await draftQuote(owner.db, org, (await newRequest(org)).id, "blank");
  must(await owner.db.rpc("save_quote", { p_org: org.id, p_quote: id, p_data: { notes: "Éà 🧽 漢字 ".repeat(200) }, p_items: Array.from({ length: 60 }, (_, i) => ({ description: `Ligne ${i} ${"mot".repeat(80)}`, quantity: 1, unit: "m²", unit_price_cents: 100, discount_percent: 0, vat_rate: 20 })) as never }));
  const { quote_items, ...quote } = must(await owner.db.from("quotes").select("*, quote_items(*)").eq("id", id).single());
  const pdf = await renderQuotePdf(org, { quote, items: quote_items, contact: null });
  expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
});
it("numérote sans doublon en parallèle", async () => {
  const list = await Promise.all(Array.from({ length: 10 }, () => newRequest(org)));
  expect(new Set(list.map((r) => r.reference)).size).toBe(10);
});
