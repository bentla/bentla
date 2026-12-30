import { NextResponse } from "next/server";
import { adminClient } from "@/server/supabase";

export async function GET() {
  const { error } = await adminClient().from("organizations").select("id", { head: true }).limit(1);
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
