import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { approveQuote, confirmEstimate, deleteQuote, recordDecision, resendQuote, reviseQuote, sendQuote, setContractEnd } from "@/actions/quotes";
import { ActionForm, Submit } from "@/components/action-form";
import { Activity } from "@/components/activity";
import { QuoteLines } from "@/components/quote-lines";
import { QuoteBadge } from "@/components/status";
import { Badge, Card, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { euro } from "@/core/pricing";
import { formatDate, formatShort } from "@/core/slots";
import { atLeast, getContext } from "@/server/context";
import { quoteLink } from "@/server/links";
import { must } from "@/server/supabase";
import { QuoteEditor } from "./editor";

export const metadata = { title: "Devis" };
export default async function QuotePage({ params }: PageProps<"/app/[org]/devis/[id]">) {
  const { org: slug, id } = await params;
  const ctx = await getContext(slug);
  if (!z.guid().safeParse(id).success) notFound();
  const { data } = await ctx.db.from("quotes").select("*, contacts(name, email, companies(name)), quote_requests(id, reference), quote_items(*), quote_versions(version, created_at, created_by, snapshot)").eq("org_id", ctx.org.id).eq("id", id).order("position", { referencedTable: "quote_items" }).maybeSingle();
  if (!data) notFound();
  const { contacts: contact, quote_requests: request, quote_items: items, quote_versions: versions, ...q } = data;
  const [mail, logs, members] = await Promise.all([ctx.db.from("email_messages").select("status, error, to_email").eq("org_id", ctx.org.id).eq("quote_id", id).eq("template_key", "quote_sent").order("occurred_at", { ascending: false }).limit(1).maybeSingle(), ctx.db.from("activity_logs").select("*").eq("org_id", ctx.org.id).eq("entity_id", id).order("id", { ascending: false }).limit(40), ctx.db.from("memberships").select("users(id, full_name, email)").eq("org_id", ctx.org.id)]);
  const names = new Map(must(members).map((m) => [m.users.id, m.users.full_name || m.users.email]));
  const write = atLeast(ctx.role, "member"), admin = atLeast(ctx.role, "admin");
  const hidden = { org: slug, id };
  const draft = q.status === "draft";

  return (
    <>
      <PageHeader title={`${q.kind === "estimate" ? "Estimation" : "Devis"} ${q.number}`} description={<span className="flex flex-wrap items-center gap-2">{contact?.companies?.name ?? contact?.name ?? "Sans destinataire"} · version {q.version} <QuoteBadge status={q.status} />{q.is_demo ? <Badge tone="violet">Tarifs fictifs</Badge> : null}</span>}>
        {request ? <Button asChild variant="outline"><Link href={`/app/${slug}/demandes/${request.id}`}>Demande {request.reference}</Link></Button> : null}
        <Button asChild variant="outline"><a href={`/api/quotes/${id}/pdf`} target="_blank" rel="noreferrer">Aperçu PDF</a></Button>
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title={draft && write ? "Contenu du devis" : "Contenu"} description={draft && write ? "Enregistrez vos changements avant de valider." : undefined}>
          {draft && write ? <QuoteEditor key={q.updated_at} org={slug} id={id} quote={q} items={items} defaultVat={items[0]?.vat_rate ?? 20} /> : <><QuoteLines quote={q} items={items} />{q.notes ? <p className="mt-5 text-sm whitespace-pre-wrap text-muted-foreground">{q.notes}</p> : null}</>}
        </Card>
        <div className="space-y-5">
          <Card title="Prochaine étape">
            <div className="space-y-4">
              {draft && q.kind === "estimate" ? <><Notice tone="amber">Une visite est nécessaire avant d&apos;établir un devis définitif.</Notice>{write ? <ActionForm action={confirmEstimate} hidden={hidden}><Submit variant="outline">Transformer en devis</Submit></ActionForm> : null}</>
                : draft ? admin ? <ActionForm action={approveQuote} hidden={hidden}><p className="mb-3 text-muted-foreground">Relisez les lignes et le montant : {euro(q.total_cents)} TTC{q.billing_period === "month" ? " par mois" : ""}. Une fois validé, le devis est verrouillé.</p><Submit disabled={!items.length}>Valider le devis</Submit></ActionForm> : <p>Un responsable doit relire et valider ce devis.</p>
                : q.status === "approved" ? admin ? <><p className="text-muted-foreground">Validé par {names.get(q.approved_by ?? "") ?? "un ancien membre"} le {formatDate(q.approved_at!)}. Destinataire : {contact?.email ?? "adresse manquante"}.</p><ActionForm action={sendQuote} hidden={hidden}><Submit>{ctx.org.is_demo ? "Simuler l'envoi" : "Envoyer au client"}</Submit></ActionForm></> : <p>Un responsable peut maintenant envoyer ce devis.</p>
                : q.status === "sent" ? <><p>Envoyé le {formatDate(q.sent_at!)}. En attente de réponse.</p>
                    {!mail.data || mail.data.status === "failed" || mail.data.status === "bounced" ? <Notice tone="red">{mail.data?.status === "bounced" ? `L'adresse ${mail.data.to_email} a rejeté l'email.` : `L'email n'est pas parti${mail.data?.error ? ` : ${mail.data.error}` : ""}. Renvoyez-le.`}</Notice> : mail.data.status === "simulated" ? <Notice tone="violet">Envoi simulé : aucun email n&apos;est parti.</Notice> : null}
                    <p><a className="text-primary underline" href={quoteLink(q.id, q.version)} target="_blank" rel="noreferrer">Voir la page du client</a></p>
                    {admin ? <ActionForm action={resendQuote} hidden={hidden}><Submit variant="outline" size="sm">Renvoyer l&apos;email</Submit></ActionForm> : null}
                    {write ? <details><summary className="font-medium text-primary">Enregistrer une réponse reçue autrement</summary><div className="mt-3 space-y-3">
                      <ActionForm action={recordDecision} hidden={{ ...hidden, decision: "accepted" }}><Textarea name="note" aria-label="Précision" placeholder="Accord reçu par téléphone le…" className="mb-2 min-h-14" /><Submit size="sm">Accepté</Submit></ActionForm>
                      <ActionForm action={recordDecision} hidden={{ ...hidden, decision: "refused" }}><Textarea name="note" aria-label="Motif" placeholder="Motif du refus" className="mb-2 min-h-14" /><Submit size="sm" variant="outline">Refusé</Submit></ActionForm></div></details> : null}</>
                : q.status === "accepted" ? <><Notice tone="green">Accepté le {formatDate(q.decided_at!)}{q.decision_note ? ` — ${q.decision_note}` : ""}</Notice>
                    {write ? <ActionForm key={q.contract_end_date} action={setContractEnd} hidden={hidden}><Field label="Fin du contrat" help="Sert à l'automatisation « Contrat arrivant à échéance »."><Input type="date" name="contract_end_date" defaultValue={q.contract_end_date ?? ""} /></Field><Submit size="sm" variant="outline" className="mt-2">Enregistrer</Submit></ActionForm> : null}</>
                : <Notice tone="neutral">{q.status === "refused" ? `Refusé le ${formatDate(q.decided_at!)}${q.decision_note ? ` — ${q.decision_note}` : ""}` : "Ce devis a expiré."}</Notice>}
              {write && ["approved", "sent", "refused", "expired"].includes(q.status) ? <ActionForm action={reviseQuote} hidden={hidden} confirm={q.status === "sent" ? "Le lien envoyé au client ne fonctionnera plus et les relances seront arrêtées. Continuer ?" : undefined} className="border-t pt-4"><Submit variant="outline" size="sm">{q.status === "approved" ? "Revenir au brouillon" : "Créer une nouvelle version"}</Submit></ActionForm> : null}
              {admin && !q.sent_at && draft ? <ActionForm action={deleteQuote} hidden={hidden} confirm="Supprimer définitivement ce brouillon ?" className="border-t pt-4"><Submit variant="destructive" size="sm">Supprimer</Submit></ActionForm> : null}
            </div>
          </Card>
          {versions.length ? <Card title="Versions validées"><ul className="space-y-2">{versions.sort((a, b) => b.version - a.version).map((v) => { const s = v.snapshot as { quote: { total_cents: number } }; return <li key={v.version} className="flex items-center justify-between gap-2"><a className="text-primary hover:underline" href={`/api/quotes/${id}/pdf?version=${v.version}`} target="_blank" rel="noreferrer">Version {v.version}</a><span className="text-[13px] text-muted-foreground tabular-nums">{euro(s.quote.total_cents)} TTC · {formatShort(v.created_at)}</span></li>; })}</ul></Card> : null}
          <Card title="Historique"><Activity logs={must(logs)} names={names} /></Card>
        </div>
      </div>
    </>
  );
}
