import { NextResponse } from "next/server";
import { getService, slotsFor } from "@/lib/data";
import { isValidDate } from "@/lib/slots";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const id = Number(p.get("serviceId"));
  const date = p.get("date") ?? "";
  const service = Number.isInteger(id) ? await getService(id) : undefined;
  if (!service || !service.active || !isValidDate(date)) {
    return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  }
  return NextResponse.json({ slots: await slotsFor(service, date) });
}
