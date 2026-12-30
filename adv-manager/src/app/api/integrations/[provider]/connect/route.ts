import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { atLeast, getContext } from "@/server/context";
import { randomToken, signToken } from "@/server/crypto";
import { env } from "@/server/env";
import { fail } from "@/server/http";
import { oauthClient, PROVIDERS, type OAuthProvider } from "@/server/integrations/oauth";

export async function GET(req: Request, { params }: RouteContext<"/api/integrations/[provider]/connect">) {
  const { provider } = await params;
  if (!Object.hasOwn(PROVIDERS, provider)) return fail(404, "Fournisseur inconnu.");
  const p = provider as OAuthProvider;
  const ctx = await getContext(new URL(req.url).searchParams.get("org") ?? "");
  const client = oauthClient(p);
  if (!atLeast(ctx.role, "admin") || ctx.org.is_demo) return fail(403, "Connexion non autorisée.");
  if (!client) return fail(503, "Intégration non configurée.");
  const nonce = randomToken(), verifier = randomToken();
  (await cookies()).set("adv_oauth", `${nonce}.${verifier}`, { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https"), path: "/api/integrations", maxAge: 600 });
  const url = new URL(PROVIDERS[p].authorize);
  url.search = new URLSearchParams({
    client_id: client.id, redirect_uri: client.redirect, response_type: "code", scope: PROVIDERS[p].scopes.join(" "), ...PROVIDERS[p].extra,
    state: signToken("oauth", [p, ctx.org.slug, ctx.user.id, nonce].join("|"), 600), code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  return NextResponse.redirect(url);
}
