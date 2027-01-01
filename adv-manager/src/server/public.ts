import "server-only";
import { parseOrg } from "./context";
import { verifyToken } from "./crypto";
import { adminClient } from "./supabase";
import { z } from "zod";

const id = (s: string | null | undefined) => (z.guid().safeParse(s).success ? s! : null);

/** Ressources accessibles par lien signé. null : lien invalide, expiré ou remplacé. */
export async function quoteFromToken(token: string) {
  const [quoteId, version] = (verifyToken("quote", token) ?? "").split(":");
  if (!id(quoteId)) return null;
  const { data } = await adminClient().from("quotes").select("*, organizations(*), contacts(name, email, companies(name)), quote_items(*)").eq("id", quoteId).eq("version", Number(version)).in("status", ["sent", "accepted", "refused", "expired"]).order("position", { referencedTable: "quote_items" }).maybeSingle();
  if (!data) return null;
  const { organizations, contacts, quote_items, ...quote } = data;
  const expired = quote.status === "expired" || (quote.status === "sent" && quote.valid_until !== null && quote.valid_until < new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" }));
  return { quote, org: parseOrg(organizations), items: quote_items, contact: contacts ? { name: contacts.name, email: contacts.email, company: contacts.companies?.name ?? null } : null, expired };
}
export async function visitFromToken(token: string) {
  const v = id(verifyToken("visit", token));
  if (!v) return null;
  const { data } = await adminClient().from("appointments").select("*, organizations(*), quote_requests(reference)").eq("id", v).maybeSingle();
  return data ? { appointment: data, org: parseOrg(data.organizations), reference: data.quote_requests.reference } : null;
}
export async function requestFromToken(token: string) {
  const v = id(verifyToken("complete", token));
  if (!v) return null;
  const { data } = await adminClient().from("quote_requests").select("*, organizations(*)").eq("id", v).maybeSingle();
  return data ? { request: data, org: parseOrg(data.organizations) } : null;
}
export async function contactFromToken(token: string) {
  const v = id(verifyToken("unsubscribe", token));
  if (!v) return null;
  return (await adminClient().from("contacts").select("id, unsubscribed_at, organizations(name)").eq("id", v).maybeSingle()).data;
}
