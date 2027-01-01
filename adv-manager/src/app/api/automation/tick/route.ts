import { NextResponse } from "next/server";
import { z } from "zod";
import { tick } from "@/server/automation";
import { automationAllowed, fail, parseJson, readBody } from "@/server/http";

export const maxDuration = 60;
/** Planifie puis exécute les relances dues, pour une organisation ou pour toutes. */
export async function POST(req: Request) {
  if (!automationAllowed(req.headers)) return fail(401, "Non autorisé.");
  const body = await readBody(req, 10_000);
  const input = z.object({ org_id: z.guid().optional() }).safeParse(body ? parseJson(body) : {});
  if (!input.success) return fail(400, "Requête invalide.");
  const { planned, results } = await tick(input.data.org_id);
  return NextResponse.json({ planned, executed: results.length, failed: results.filter((r) => r.status === "failed").length, results });
}
