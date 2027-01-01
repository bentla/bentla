import "server-only";
import type { QuoteLine } from "@/core/pricing";
import { formatDate } from "@/core/slots";
import { renderTemplate } from "@/core/workflows";
import { quoteAmount } from "./automation";
import type { Org } from "./context";
import { sendEmail } from "./email/send";
import { UserError } from "./errors";
import { quoteLink } from "./links";
import { renderQuotePdf } from "./pdf";
import { computePricing } from "./requests";
import { adminClient, must, type Db } from "./supabase";

/** Brouillon de devis, avec les droits de l'utilisateur. `calculated` applique les règles tarifaires ou s'arrête ; `blank` laisse les lignes vides. */
export async function draftQuote(db: Db, org: Org, requestId: string, mode: "calculated" | "blank"): Promise<string> {
  const r = must(await db.from("quote_requests").select("*, services(name), appointments(status, report)").eq("org_id", org.id).eq("id", requestId).maybeSingle());
  const visit = r.appointments.find((a) => a.status === "done");
  let lines: QuoteLine[] = [], period = "once", demo = org.is_demo;
  if (mode === "calculated") {
    const p = await computePricing(db, org, r);
    if (!p.ok) throw new UserError(p.message);
    lines = p.lines; period = p.period; demo ||= p.rule.is_demo;
  }
  const report = (visit?.report as { summary?: string } | null)?.summary;
  return must(await db.rpc("save_quote", {
    p_org: org.id, p_quote: null as never, p_items: lines as never,
    p_data: {
      request_id: r.id, contact_id: r.contact_id, kind: r.requires_visit && !visit ? "estimate" : "quote", is_demo: demo, title: r.services?.name ?? "", billing_period: period,
      notes: report ? `Établi après visite technique : ${report}`.slice(0, 4000) : "", valid_until: new Date(Date.now() + org.settings.quote_validity_days * 864e5).toISOString().slice(0, 10),
    },
  }));
}

export async function deliverQuote(db: Db, org: Org, id: string): Promise<string> {
  const q = must(await db.from("quotes").select("*, contacts(name, email, companies(name)), quote_items(*)").eq("org_id", org.id).eq("id", id).order("position", { referencedTable: "quote_items" }).maybeSingle());
  const { contacts, quote_items, ...quote } = q;
  const to = contacts?.email;
  if (!contacts || !to) throw new UserError("Le contact n'a pas d'adresse email.");
  const tpl = must(await db.from("email_templates").select("subject, body").eq("org_id", org.id).eq("key", "quote_sent").maybeSingle());
  const vars = { contact: contacts.name, entreprise: org.name, numero_devis: quote.number, montant: quoteAmount(quote), validite: quote.valid_until ? formatDate(quote.valid_until) : "", lien: quoteLink(quote.id, quote.version), signature: org.settings.legal_name || org.name };
  const [subject, body] = [renderTemplate(tpl.subject, vars), renderTemplate(tpl.body, vars)];
  if (subject.unknown.length || body.unknown.length) throw new UserError("Le modèle d'email contient une variable inconnue. Corrigez-le dans les paramètres.");
  const pdf = await renderQuotePdf(org, { quote, items: quote_items, contact: { name: contacts.name, email: contacts.email, company: contacts.companies?.name ?? null } });
  const res = await sendEmail(adminClient(), org, { to, subject: subject.text, body: body.text, requestId: quote.request_id, quoteId: quote.id, contactId: quote.contact_id, templateKey: "quote_sent", attachments: [{ filename: `${quote.number}.pdf`, content: Buffer.from(pdf) }] });
  if (res.status === "failed") throw new UserError(`L'email n'est pas parti : ${res.error}. Utilisez « Renvoyer l'email ».`);
  return res.status === "simulated" ? "Envoi simulé : aucun email n'est parti. Le message est visible dans Communications." : `Devis envoyé à ${to}.`;
}
