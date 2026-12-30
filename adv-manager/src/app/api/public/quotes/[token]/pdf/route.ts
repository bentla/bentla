import { allowIp, fail } from "@/server/http";
import { renderQuotePdf } from "@/server/pdf";
import { quoteFromToken } from "@/server/public";

export async function GET(req: Request, { params }: RouteContext<"/api/public/quotes/[token]/pdf">) {
  if (!(await allowIp(req.headers, "pdf", 60, 600))) return fail(429, "Trop de téléchargements. Réessayez plus tard.");
  const d = await quoteFromToken((await params).token);
  if (!d) return fail(404, "Lien invalide ou expiré.");
  const pdf = await renderQuotePdf(d.org, d);
  return new Response(pdf as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${d.quote.number}.pdf"`, "Cache-Control": "private, no-store" } });
}
