import { NextResponse } from "next/server";
import { tick } from "@/server/automation";
import { automationAllowed, fail } from "@/server/http";
import { syncMailboxes } from "@/server/integrations/sync";

export const maxDuration = 300;
/** Lit les boîtes connectées avant de relancer : une réponse reçue arrête la relance prévue. */
export async function POST(req: Request) {
  if (!automationAllowed(req.headers)) return fail(401, "Non autorisé.");
  const report = await syncMailboxes();
  const { results } = await tick();
  return NextResponse.json({ mailboxes: report.length, failed: report.filter((r) => r.error).length, report, executed: results.length });
}
