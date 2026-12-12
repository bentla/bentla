import { NextResponse } from "next/server";
import { getService, openDays } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("serviceId"));
  const service = Number.isInteger(id) ? await getService(id) : undefined;
  if (!service || !service.active) return NextResponse.json({ error: "Prestation introuvable" }, { status: 404 });
  return NextResponse.json({ days: await openDays(service) });
}
