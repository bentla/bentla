import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { atLeast, getContext } from "@/server/context";
import { safeEqual, verifyToken } from "@/server/crypto";
import { env } from "@/server/env";
import { fail } from "@/server/http";
import { accountEmail, exchangeCode, PROVIDERS, storeSecret, type OAuthProvider } from "@/server/integrations/oauth";
import { adminClient, check, must } from "@/server/supabase";

export async function GET(req: Request, { params }: RouteContext<"/api/integrations/[provider]/callback">) {
  const { provider } = await params;
  const q = new URL(req.url).searchParams;
  const [p, slug, userId, nonce] = (verifyToken("oauth", q.get("state") ?? "") ?? "").split("|");
  const jar = await cookies();
  const [cookieNonce, verifier] = (jar.get("adv_oauth")?.value ?? "").split(".");
  jar.delete({ name: "adv_oauth", path: "/api/integrations" });
  // L'état signé, le cookie du navigateur et la session doivent désigner la même demande.
  if (!nonce || !verifier || p !== provider || !Object.hasOwn(PROVIDERS, provider) || !safeEqual(nonce, cookieNonce)) return fail(400, "La demande de connexion a expiré. Recommencez depuis la page Intégrations.");
  const ctx = await getContext(slug);
  if (ctx.user.id !== userId || !atLeast(ctx.role, "admin") || ctx.org.is_demo) return fail(403, "Connexion non autorisée.");
  const back = (query: string) => NextResponse.redirect(`${env().APP_URL}/app/${slug}/integrations?${query}`);
  const code = q.get("code");
  if (!code) return back("erreur=refus");
  try {
    const kind = provider as OAuthProvider, db = adminClient();
    const tokens = await exchangeCode(kind, code, verifier);
    const email = (await accountEmail(kind, tokens.access)).toLowerCase();
    const previous = (await db.from("integration_connections").select("id, account_email").eq("org_id", ctx.org.id).eq("provider", kind).maybeSingle()).data;
    const c = must(await db.from("integration_connections").upsert({
      org_id: ctx.org.id, provider: kind, status: "active", account_email: email, last_error: null, created_by: ctx.user.id,
      // Une autre boîte repart de maintenant : son historique n'est pas importé.
      ...(previous && previous.account_email !== email ? { last_synced_at: null, created_at: new Date().toISOString() } : {}),
    }, { onConflict: "org_id,provider" }).select("id").single());
    await storeSecret(db, c.id, tokens);
    check(await ctx.db.rpc("log_activity", { p_org: ctx.org.id, p_action: "integration.connected", p_type: "integration", p_id: c.id, p_details: { provider: kind } }));
    return back("connecte=1");
  } catch (e) {
    console.error("Connexion OAuth", e instanceof Error ? e.message : e);
    return back("erreur=echec");
  }
}
