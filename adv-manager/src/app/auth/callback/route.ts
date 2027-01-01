import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/server/env";
import { userClient } from "@/server/supabase";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const next = req.nextUrl.searchParams.get("next") === "/mot-de-passe" ? "/mot-de-passe" : "/";
  if (code) {
    const { error } = await (await userClient()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(env().APP_URL + next);
  }
  return NextResponse.redirect(`${env().APP_URL}/connexion?lien=expire`);
}
