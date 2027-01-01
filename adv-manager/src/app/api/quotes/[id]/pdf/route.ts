import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseOrg } from "@/server/context";
import { fail } from "@/server/http";
import { renderQuotePdf, type QuoteDocument } from "@/server/pdf";
import { userClient } from "@/server/supabase";

/** PDF du devis courant, ou d'une version archivée avec ?version=n. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/quotes/[id]/pdf">) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) return fail(404, "Devis introuvable.");
  const db = await userClient();
  const { data } = await db.from("quotes").select("*, organizations(*), contacts(name, email, companies(name)), quote_items(*)").eq("id", id).order("position", { referencedTable: "quote_items" }).maybeSingle();
  if (!data) return fail(404, "Devis introuvable.");
  const { organizations, contacts, quote_items, ...quote } = data;
  let doc: QuoteDocument = { quote, items: quote_items, contact: contacts ? { name: contacts.name, email: contacts.email, company: contacts.companies?.name ?? null } : null };
  const version = Number(req.nextUrl.searchParams.get("version"));
  if (version) {
    const v = (await db.from("quote_versions").select("snapshot").eq("quote_id", id).eq("version", version).maybeSingle()).data;
    if (!v) return fail(404, "Version introuvable.");
    doc = v.snapshot as unknown as QuoteDocument;
  }
  return new Response((await renderQuotePdf(parseOrg(organizations), doc)) as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${quote.number}${version ? `-v${version}` : ""}.pdf"`, "Cache-Control": "private, no-store" } });
}
