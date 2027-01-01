import "server-only";
import { z } from "zod";
import { decrypt, encrypt } from "../crypto";
import { env } from "../env";
import { check, must, type Db } from "../supabase";

export type OAuthProvider = "google" | "microsoft";
/** Périmètre minimal : lecture des messages, gestion des événements créés par l'application. */
export const PROVIDERS: Record<OAuthProvider, { label: string; authorize: string; token: string; scopes: string[]; extra: Record<string, string> }> = {
  google: {
    label: "Gmail et Google Agenda", authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token",
    scopes: ["openid", "email", "https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"],
    extra: { access_type: "offline", prompt: "consent" },
  },
  microsoft: {
    label: "Outlook et calendrier Microsoft 365", authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["openid", "email", "offline_access", "User.Read", "Mail.Read", "Calendars.ReadWrite"], extra: { prompt: "select_account" },
  },
};
export function oauthClient(p: OAuthProvider) {
  const e = env();
  const [id, secret] = p === "google" ? [e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET] : [e.MICROSOFT_CLIENT_ID, e.MICROSOFT_CLIENT_SECRET];
  return id && secret ? { id, secret, redirect: `${e.APP_URL}/api/integrations/${p}/callback` } : null;
}

const tokenSchema = z.object({ access_token: z.string(), refresh_token: z.string().optional(), expires_in: z.coerce.number().default(3600) });
interface Stored { access: string; refresh: string; expires: number }

async function tokenRequest(p: OAuthProvider, params: Record<string, string>) {
  const c = oauthClient(p);
  if (!c) throw new Error("Intégration non configurée");
  const res = await fetch(PROVIDERS[p].token, { method: "POST", body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...params }), signal: AbortSignal.timeout(15_000) });
  // Le corps d'erreur peut contenir des éléments sensibles : seul le code HTTP est conservé.
  if (!res.ok) throw new Error(`Autorisation refusée par le fournisseur (${res.status})`);
  return tokenSchema.parse(await res.json());
}

export async function exchangeCode(p: OAuthProvider, code: string, verifier: string): Promise<Stored> {
  const t = await tokenRequest(p, { grant_type: "authorization_code", code, redirect_uri: oauthClient(p)!.redirect, code_verifier: verifier });
  if (!t.refresh_token) throw new Error("Le fournisseur n'a pas accordé d'accès durable");
  return { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
}
export async function storeSecret(db: Db, connectionId: string, value: object) {
  check(await db.from("integration_secrets").upsert({ connection_id: connectionId, ciphertext: encrypt(JSON.stringify(value)), updated_at: new Date().toISOString() }));
}
export async function readSecret<T>(db: Db, connectionId: string): Promise<T> {
  return JSON.parse(decrypt(must(await db.from("integration_secrets").select("ciphertext").eq("connection_id", connectionId).maybeSingle()).ciphertext)) as T;
}

/** Jeton d'accès valide, renouvelé si nécessaire. */
export async function accessToken(db: Db, connectionId: string, p: OAuthProvider): Promise<string> {
  const s = await readSecret<Stored>(db, connectionId);
  if (s.expires > Date.now() + 60_000) return s.access;
  const t = await tokenRequest(p, { grant_type: "refresh_token", refresh_token: s.refresh });
  await storeSecret(db, connectionId, { access: t.access_token, refresh: t.refresh_token ?? s.refresh, expires: Date.now() + t.expires_in * 1000 } satisfies Stored);
  return t.access_token;
}
export async function api<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Le fournisseur a répondu ${res.status}`);
  return (res.status === 204 ? null : await res.json()) as T;
}
export async function accountEmail(p: OAuthProvider, token: string): Promise<string> {
  if (p === "google") return (await api<{ email: string }>(token, "https://openidconnect.googleapis.com/v1/userinfo")).email;
  const me = await api<{ mail: string | null; userPrincipalName: string }>(token, "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName");
  return me.mail ?? me.userPrincipalName;
}
export async function revoke(db: Db, connectionId: string, p: OAuthProvider) {
  if (p !== "google") return; // Microsoft : la révocation se fait depuis le compte de l'utilisateur.
  try {
    const s = await readSecret<Stored>(db, connectionId);
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: s.refresh }), signal: AbortSignal.timeout(10_000) });
  } catch { /* La connexion locale est supprimée dans tous les cas. */ }
}
