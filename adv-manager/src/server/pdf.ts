import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import { euro, lineTotal } from "@/core/pricing";
import { formatDate } from "@/core/slots";
import type { Org } from "./context";
import type { Row } from "./supabase";

export interface QuoteDocument {
  quote: Row<"quotes">;
  items: Pick<Row<"quote_items">, "description" | "quantity" | "unit" | "unit_price_cents" | "discount_percent" | "vat_rate" | "line_total_cents">[];
  contact: { name: string; email: string | null; company: string | null } | null;
}
const CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
/** Les polices standard couvrent le français ; tout autre caractère est remplacé au lieu de faire échouer le document. */
const clean = (s: string) => [...s.normalize("NFC").replace(/[\u202f\u2009\u00a0]/g, " ").replace(/\t/g, " ")].map((c) => (/[\n\x20-\x7e\u00a1-\u00ff]/.test(c) || CP1252.includes(c) ? c : "?")).join("");

export async function renderQuotePdf(org: Org, d: QuoteDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [font, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const W = 595, H = 842, M = 48, ink = rgb(0.06, 0.09, 0.16), grey = rgb(0.39, 0.45, 0.55), line = rgb(0.88, 0.9, 0.93);
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const draw = (t: string, x: number, o: { size?: number; f?: PDFFont; color?: typeof ink; right?: boolean; at?: number } = {}) => {
    const s = clean(t), size = o.size ?? 10, f = o.f ?? font;
    page.drawText(s, { x: o.right ? x - f.widthOfTextAtSize(s, size) : x, y: o.at ?? y, size, font: f, color: o.color ?? ink });
  };
  const wrap = (t: string, width: number, size = 10): string[] => clean(t).split("\n").flatMap((p) => {
    const rows: string[] = [];
    let cur = "";
    for (let w of p.split(" ")) {
      while (font.widthOfTextAtSize(w, size) > width) { // mot plus long que la colonne
        let n = w.length;
        while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
        if (cur) { rows.push(cur); cur = ""; }
        rows.push(w.slice(0, n)); w = w.slice(n);
      }
      const next = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > width) { rows.push(cur); cur = w; } else cur = next;
    }
    return [...rows, cur];
  });
  const room = (h: number) => { if (y - h < M + 30) { page = pdf.addPage([W, H]); y = H - M; return true; } return false; };
  const rule = () => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.7, color: line });

  const s = org.settings, q = d.quote;
  draw(s.legal_name || org.name, M, { size: 15, f: bold });
  draw(q.kind === "estimate" ? "ESTIMATION" : "DEVIS", W - M, { size: 15, f: bold, right: true });
  y -= 18;
  const left = [s.address, s.phone, s.reply_to, s.siret && `SIRET ${s.siret}`, s.vat_number && `TVA ${s.vat_number}`].filter(Boolean) as string[];
  const right = [q.number + (q.version > 1 ? ` (version ${q.version})` : ""), `Date : ${formatDate(q.approved_at ?? q.updated_at)}`, q.valid_until ? `Valable jusqu'au ${formatDate(q.valid_until)}` : ""].filter(Boolean);
  const leftRows = left.flatMap((l) => wrap(l, 270, 9));
  for (let i = 0; i < Math.max(leftRows.length, right.length); i++) {
    if (leftRows[i]) draw(leftRows[i], M, { size: 9, color: grey });
    if (right[i]) draw(right[i], W - M, { size: 9, color: grey, right: true });
    y -= 13;
  }
  if (q.is_demo) { y -= 8; draw("DOCUMENT DE DÉMONSTRATION — tarifs fictifs, sans valeur commerciale", M, { size: 9, f: bold, color: rgb(0.71, 0.33, 0.04) }); y -= 6; }
  else if (q.status === "draft") { y -= 8; draw("BROUILLON — document non validé", M, { size: 9, f: bold, color: rgb(0.71, 0.33, 0.04) }); y -= 6; }
  y -= 16;
  draw("Client", M, { size: 9, color: grey }); y -= 14;
  for (const l of [d.contact?.company, d.contact?.name, d.contact?.email].filter(Boolean) as string[]) { draw(l.slice(0, 90), M, { f: l === d.contact?.company ? bold : font }); y -= 14; }
  y -= 12;
  if (q.title) for (const l of wrap(q.title, W - 2 * M, 12)) { draw(l, M, { size: 12, f: bold }); y -= 17; }
  y -= 8;

  const X = { desc: M, qty: 318, unit: 398, vat: 448, total: W - M };
  const head = () => {
    draw("Désignation", X.desc, { size: 8.5, color: grey }); draw("Quantité", X.qty, { size: 8.5, color: grey, right: true }); draw("Prix unit. HT", X.unit, { size: 8.5, color: grey, right: true });
    draw("TVA", X.vat, { size: 8.5, color: grey, right: true }); draw("Total HT", X.total, { size: 8.5, color: grey, right: true });
    y -= 7; rule(); y -= 15;
  };
  head();
  for (const i of d.items) {
    const rows = wrap(i.description, 215);
    if (i.discount_percent > 0) rows.push(`Remise ${i.discount_percent.toLocaleString("fr-FR")} %`);
    if (room(rows.length * 13 + 10)) head();
    draw(i.quantity.toLocaleString("fr-FR"), X.qty, { right: true }); draw(euro(i.unit_price_cents), X.unit, { right: true });
    draw(`${i.vat_rate.toLocaleString("fr-FR")} %`, X.vat, { right: true }); draw(euro(i.line_total_cents ?? lineTotal(i)), X.total, { right: true });
    for (const r of rows) { draw(r, X.desc); y -= 13; }
    if (i.unit) { draw(`Unité : ${i.unit}`.slice(0, 60), X.desc, { size: 8, color: grey }); y -= 11; }
    y -= 2; rule(); y -= 15;
  }
  room(110); y -= 4;
  const sum = (l: string, v: string, strong = false) => { draw(l, 360, { f: strong ? bold : font, size: strong ? 11.5 : 10 }); draw(v, X.total, { right: true, f: strong ? bold : font, size: strong ? 11.5 : 10 }); y -= strong ? 20 : 16; };
  const per = q.billing_period === "month" ? " par mois" : "";
  sum("Total HT", euro(q.subtotal_cents));
  if (q.discount_cents > 0) { sum(`Remise ${q.discount_percent.toLocaleString("fr-FR")} %`, `- ${euro(q.discount_cents)}`); sum("Net HT", euro(q.subtotal_cents - q.discount_cents)); }
  sum("TVA", euro(q.vat_cents));
  y -= 3; sum(`Total TTC${per}`, euro(q.total_cents), true);
  for (const t of [q.notes, s.quote_terms].filter(Boolean)) { y -= 6; for (const l of wrap(t, W - 2 * M, 9)) { room(14); draw(l, M, { size: 9, color: grey }); y -= 12; } }

  pdf.getPages().forEach((p, i, all) => p.drawText(clean(`${q.number} — page ${i + 1} / ${all.length}`), { x: M, y: 28, size: 8, font, color: grey }));
  pdf.setTitle(clean(`Devis ${q.number}`)); pdf.setAuthor(clean(org.name)); pdf.setLanguage("fr-FR");
  return pdf.save();
}
