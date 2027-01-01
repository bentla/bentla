import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const dev = process.env.NODE_ENV === "development";
const csp = (ancestors: string) => [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", `connect-src 'self' ${process.env.SUPABASE_URL ?? ""}${dev ? " ws:" : ""}`, "frame-src https://challenges.cloudflare.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", `frame-ancestors ${ancestors}`,
].join("; ");

/** Origines autorisées à afficher un formulaire dans une iframe. */
async function ancestors(key: string): Promise<string> {
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/form_allowed_origins`, {
      method: "POST", headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, "Content-Type": "application/json" }, body: JSON.stringify({ p_key: key }), signal: AbortSignal.timeout(3000),
    });
    const list = res.ok ? ((await res.json()) as string[] | null) : null;
    return ["'self'", ...(list ?? []).filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))].join(" ");
  } catch { return "'self'"; }
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/f/")) {
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", csp(await ancestors(path.split("/")[2] ?? "")));
    return res;
  }
  let response = NextResponse.next({ request });
  if (path.startsWith("/app") || path === "/") {
    const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      cookieOptions: { httpOnly: true, sameSite: "lax", secure: (process.env.APP_URL ?? "").startsWith("https") },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    // Contrôle optimiste. L'autorisation réelle est faite dans chaque page et chaque action (getContext).
    const { data } = await supabase.auth.getUser();
    if (!data.user && path.startsWith("/app")) return NextResponse.redirect(new URL("/connexion", request.url));
  }
  response.headers.set("Content-Security-Policy", csp("'none'"));
  if (/^\/(devis|rdv|completer|desinscription|invitation)\//.test(path)) {
    response.headers.set("Referrer-Policy", "same-origin"); // le jeton est dans l'URL : il ne doit pas fuiter vers un autre site
    response.headers.set("X-Robots-Tag", "noindex");
  }
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|embed.js|api/).*)"] };
