import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { freeSlots, syncAppointment } from "@/server/calendar";
import type { Org } from "@/server/context";
import { hmacHex } from "@/server/crypto";
import { exchangeCode, readSecret, storeSecret } from "@/server/integrations/oauth";
import { syncMailboxes } from "@/server/integrations/sync";
import { must } from "@/server/supabase";
import { POST as calcom } from "@/app/api/webhooks/calcom/[org]/route";
import { POST as resend } from "@/app/api/webhooks/resend/route";
import { POST as tickRoute } from "@/app/api/automation/tick/route";
import { admin, cleanup, newOrg, newRequest, newUser } from "./helpers";

vi.mock("next/server", async (load) => ({ ...(await load<typeof import("next/server")>()), after: (f: () => unknown) => void f() }));
let owner: Awaited<ReturnType<typeof newUser>>;
beforeEach(async () => { owner = await newUser(); });
afterEach(() => vi.unstubAllGlobals());
afterAll(cleanup);

/** Remplace uniquement les fournisseurs externes ; la base locale reste réelle. */
function mockProviders(handler: (url: URL, init: RequestInit) => unknown) {
  const real = globalThis.fetch, calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (["127.0.0.1", "localhost"].includes(url.hostname)) return real(input, init);
    calls.push(`${init.method ?? "GET"} ${url.hostname}${url.pathname}`);
    const r = handler(url, init);
    return r instanceof Response ? r : Response.json(r ?? {});
  });
  return calls;
}
async function connect(org: Org, provider: "google" | "microsoft", expires = Date.now() + 3600_000) {
  const c = must(await admin.from("integration_connections").insert({ org_id: org.id, provider, account_email: "moi@exemple.invalid" }).select("id").single());
  await storeSecret(admin, c.id, { access: "ancien", refresh: "durable", expires });
  return c.id;
}
const b64 = (s: string) => Buffer.from(s).toString("base64url");

it("échange le code OAuth avec PKCE et chiffre les jetons", async () => {
  let sent = new URLSearchParams();
  mockProviders((_, init) => { sent = init.body as URLSearchParams; return { access_token: "A", refresh_token: "R", expires_in: 3600 }; });
  const t = await exchangeCode("google", "code", "verifieur");
  expect([sent.get("code_verifier"), t.refresh]).toEqual(["verifieur", "R"]);
  const org = await newOrg(owner.db), id = await connect(org, "google");
  const raw = must(await admin.from("integration_secrets").select("ciphertext").eq("connection_id", id).single()).ciphertext;
  expect(raw).not.toContain("durable");
  expect(await readSecret<{ refresh: string }>(admin, id)).toMatchObject({ refresh: "durable" });
});
it("lit Gmail avec un jeton renouvelé, sans doublon", async () => {
  const org = await newOrg(owner.db); await connect(org, "google", Date.now() - 1);
  const calls = mockProviders((u, init) => {
    if (u.hostname === "oauth2.googleapis.com") return { access_token: "neuf", expires_in: 3600 };
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer neuf");
    if (u.pathname.endsWith("/messages")) return { messages: [{ id: "m1" }] };
    return { id: "m1", threadId: "t1", internalDate: String(Date.now()), payload: { mimeType: "text/plain", headers: [{ name: "From", value: "Client <client@exemple.invalid>" }, { name: "Subject", value: "Demande de devis" }, { name: "Message-ID", value: "<a@b>" }], body: { size: 1, data: b64("Bonjour, je souhaite un devis pour le nettoyage de bureaux de 90 m² à 77000 Melun.") } } };
  });
  expect((await syncMailboxes(org.id))[0].counts).toEqual({ created: 1 });
  expect((await syncMailboxes(org.id))[0].counts).toEqual({ duplicate: 1 });
  expect(calls.filter((c) => c.includes("oauth2")).length).toBe(1);
});
it("lit Outlook et signale une autorisation retirée", async () => {
  const org = await newOrg(owner.db), id = await connect(org, "microsoft");
  mockProviders((u) => u.pathname.endsWith("/messages") ? { value: [{ id: "o1", conversationId: "c1", internetMessageId: "<o1@x>", subject: "Demande de devis", receivedDateTime: new Date().toISOString(), hasAttachments: false, from: { emailAddress: { address: "Ms@exemple.invalid", name: "Ms" } }, toRecipients: [], body: { contentType: "html", content: "<p>Bonjour, un devis svp pour nettoyage de vitres, 40 m² à 77000 Melun</p>" } }] } : {});
  expect((await syncMailboxes(org.id))[0].counts).toEqual({ created: 1 });
  mockProviders(() => new Response("{}", { status: 401 }));
  expect((await syncMailboxes(org.id))[0].error).toMatch(/401/);
  expect(must(await admin.from("integration_connections").select("status").eq("id", id).single()).status).toBe("error");
});
it("tient compte de l'agenda connecté et y inscrit la visite", async () => {
  const org = await newOrg(owner.db);
  const [first] = (await freeSlots(admin, org)).slots;
  await connect(org, "google");
  const calls = mockProviders((u) => u.pathname.endsWith("/freeBusy") ? { calendars: { primary: { busy: [first] } } } : { id: "evt1" });
  expect((await freeSlots(admin, org)).slots[0].start).not.toBe(first.start);
  const r = await newRequest(org);
  const a = must(await admin.from("appointments").insert({ org_id: org.id, request_id: r.id, status: "confirmed", starts_at: first.start, ends_at: first.end }).select("id").single());
  await syncAppointment(admin, org, a.id);
  expect(must(await admin.from("appointments").select("provider, external_id").eq("id", a.id).single())).toEqual({ provider: "google", external_id: "evt1" });
  must(await admin.from("appointments").update({ status: "cancelled" }).eq("id", a.id).select("id"));
  await syncAppointment(admin, org, a.id);
  expect(calls.at(-1)).toMatch(/^DELETE .*evt1$/);
});
it("n'écrit jamais dans un agenda réel en démonstration", async () => {
  const org = await newOrg(owner.db, { is_demo: true }); await connect(org, "google");
  const calls = mockProviders(() => ({}));
  await freeSlots(admin, org); await syncMailboxes(org.id);
  expect(calls).toEqual([]);
});
it("webhook Cal.com : signature, réservation, rejeu, annulation", async () => {
  const org = await newOrg(owner.db), r = await newRequest(org, { contact_email: "cal@exemple.invalid" });
  const c = must(await admin.from("integration_connections").insert({ org_id: org.id, provider: "calcom" }).select("id").single());
  await storeSecret(admin, c.id, { secret: "s3cret" });
  const start = new Date(Date.now() + 5 * 864e5);
  const send = (triggerEvent: string, uid: string, secret = "s3cret", extra = {}) => {
    const body = JSON.stringify({ triggerEvent, payload: { uid, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600_000).toISOString(), attendees: [{ email: "Cal@exemple.invalid" }], ...extra } });
    return calcom(new Request("http://x", { method: "POST", body, headers: { "x-cal-signature-256": hmacHex(secret, body) } }), { params: Promise.resolve({ org: org.id }) });
  };
  const list = async () => must(await admin.from("appointments").select("status, external_id").eq("request_id", r.id));
  expect((await send("BOOKING_CREATED", "u1", "faux")).status).toBe(401);
  expect(await list()).toEqual([]);
  await send("BOOKING_CREATED", "u1"); await send("BOOKING_CREATED", "u1");
  expect(await list()).toEqual([{ status: "confirmed", external_id: "u1" }]);
  await send("BOOKING_RESCHEDULED", "u2", undefined, { rescheduleUid: "u1" });
  expect(await list()).toEqual([{ status: "confirmed", external_id: "u2" }]);
  await send("BOOKING_CANCELLED", "u2");
  expect(await list()).toEqual([{ status: "cancelled", external_id: "u2" }]);
});
it("webhook Resend : signature et rejet prioritaire", async () => {
  const org = await newOrg(owner.db), id = crypto.randomUUID();
  const t = must(await admin.from("email_threads").insert({ org_id: org.id, provider: "app", provider_thread_id: "t" }).select("id").single());
  must(await admin.from("email_messages").insert({ org_id: org.id, thread_id: t.id, provider: "resend", provider_message_id: id, direction: "outbound", status: "sent" }).select("id"));
  const send = (type: string, valid = true) => {
    const body = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: id } }), ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac("sha256", valid ? "secret-de-test-local" : "faux").update(`msg_1.${ts}.${body}`).digest("base64");
    return resend(new Request("http://x", { method: "POST", body, headers: { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${sig}` } }));
  };
  const status = async () => must(await admin.from("email_messages").select("status").eq("provider_message_id", id).single()).status;
  expect((await send("email.bounced", false)).status).toBe(401);
  expect(await status()).toBe("sent");
  await send("email.bounced"); await send("email.delivered");
  expect(await status()).toBe("bounced");
});
it("ferme les routes d'automatisation sans jeton", async () => {
  expect((await tickRoute(new Request("http://x", { method: "POST" }))).status).toBe(401);
  expect((await tickRoute(new Request("http://x", { method: "POST", headers: { authorization: "Bearer faux" } }))).status).toBe(401);
});
