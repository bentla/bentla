import { notFound } from "next/navigation";
import { decideQuote } from "@/actions/public";
import { ActionForm, Submit } from "@/components/action-form";
import { PublicShell } from "@/components/public-shell";
import { QuoteLines } from "@/components/quote-lines";
import { Check, Field, Input, Notice, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/core/slots";
import { quoteFromToken } from "@/server/public";

export const metadata = { title: "Votre devis", robots: { index: false } };
export default async function PublicQuote({ params }: PageProps<"/devis/[token]">) {
  const { token } = await params;
  const d = await quoteFromToken(token);
  if (!d) notFound();
  const { quote: q, org } = d;
  return (
    <PublicShell org={org.settings.legal_name || org.name} demo={org.is_demo}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Devis {q.number}</h1><p className="text-muted-foreground">{q.title}{q.valid_until ? ` · valable jusqu'au ${formatDate(q.valid_until)}` : ""}</p></div>
        <Button asChild variant="outline"><a href={`/api/public/quotes/${token}/pdf`}>Télécharger le PDF</a></Button>
      </div>
      <QuoteLines quote={q} items={d.items} />
      {q.notes ? <p className="mt-6 text-sm whitespace-pre-wrap text-muted-foreground">{q.notes}</p> : null}
      <div className="mt-8 border-t pt-6">
        {q.status === "accepted" ? <Notice tone="green">Devis accepté le {formatDate(q.decided_at!)}. Merci, l&apos;entreprise vous recontacte pour la suite.</Notice>
          : q.status === "refused" ? <Notice tone="neutral">Votre refus a été enregistré le {formatDate(q.decided_at!)}.</Notice>
          : d.expired ? <Notice tone="amber">Ce devis n&apos;est plus valable. Contactez l&apos;entreprise pour en recevoir un nouveau.</Notice>
          : <div className="grid gap-8 sm:grid-cols-2">
              <ActionForm action={decideQuote} hidden={{ token, decision: "accepted" }} className="space-y-4">
                <h2 className="font-semibold">Accepter ce devis</h2>
                <Field label="Votre nom et prénom"><Input name="name" required minLength={2} maxLength={120} autoComplete="name" /></Field>
                <Check name="agree" required label="J'ai lu ce devis et je l'accepte." />
                <Submit>Accepter le devis</Submit>
              </ActionForm>
              <ActionForm action={decideQuote} hidden={{ token, decision: "refused", name: "" }} className="space-y-4">
                <h2 className="font-semibold">Refuser</h2>
                <Field label="Motif (facultatif)"><Textarea name="note" maxLength={1000} /></Field>
                <Submit variant="outline">Refuser le devis</Submit>
              </ActionForm>
            </div>}
      </div>
    </PublicShell>
  );
}
