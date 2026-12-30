import "server-only";
import { NextResponse } from "next/server";
import { hashIp, safeEqual } from "./crypto";
import { env } from "./env";
import { adminClient } from "./supabase";

export const fail = (status: number, error: string, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

/** Vercel renseigne x-real-ip. Derrière un autre proxy, il doit écraser cet en-tête. */
export const clientIp = (h: Headers) => h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "inconnue";

/** Vrai si la requête est acceptée. En cas de panne du compteur, on refuse plutôt que d'ouvrir. */
export async function allow(scope: string, id: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await adminClient().rpc("check_rate_limit", { p_key: `${scope}:${id}`, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) { console.error("Limitation de débit", error.message); return false; }
  return data;
}
export const allowIp = (h: Headers, scope: string, limit: number, windowSeconds: number) => allow(scope, hashIp(clientIp(h)), limit, windowSeconds);

/** Lit un corps JSON en bornant sa taille réelle, sans se fier à Content-Length. */
export async function readBody(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of req.body as unknown as AsyncIterable<Uint8Array>) {
    if ((size += c.length) > maxBytes) return null;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export const parseJson = (s: string | null): unknown => { try { return s === null ? null : JSON.parse(s); } catch { return null; } };

/** Authentifie l'orchestrateur. Sans jeton configuré, les routes d'automatisation sont fermées. */
export function automationAllowed(h: Headers): boolean {
  const expected = env().AUTOMATION_TOKEN, given = h.get("authorization")?.replace(/^Bearer /, "");
  return Boolean(expected && expected.length >= 32 && given && safeEqual(given, expected));
}
