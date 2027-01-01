import { NextResponse } from "next/server";
import { purgePending } from "@/server/files";
import { automationAllowed, fail } from "@/server/http";
import { adminClient, must } from "@/server/supabase";

/** Entretien quotidien : devis dont la validité est dépassée et fichiers téléversés sans demande. */
export async function POST(req: Request) {
  if (!automationAllowed(req.headers)) return fail(401, "Non autorisé.");
  const db = adminClient();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const expired = must(await db.from("quotes").update({ status: "expired" }).eq("status", "sent").lt("valid_until", today).select("id"));
  return NextResponse.json({ expired_quotes: expired.length, purged_files: await purgePending(db) });
}
