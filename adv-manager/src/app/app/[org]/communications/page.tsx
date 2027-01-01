import Link from "next/link";
import { z } from "zod";
import { replyToRequest, reviewMessage, simulateIncoming } from "@/actions/communications";
import { ActionForm, Submit } from "@/components/action-form";
import { MessageBadge } from "@/components/status";
import { Badge, Card, Empty, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { CLASSIFICATION_LABELS, CLASSIFICATIONS, type Classification, type ExtractedField } from "@/core/extraction";
import { displayValue } from "@/core/form";
import { formatShort } from "@/core/slots";
import { atLeast, getContext } from "@/server/context";
import { emailIsLive } from "@/server/email/send";
import { loadFields } from "@/server/requests";
import { must, type Row } from "@/server/supabase";

export const metadata = { title: "Communications" };
export default async function Communications({ params, searchParams }: PageProps<"/app/[org]/communications">) {
  const ctx = await getContext((await params).org);
  const sp = await searchParams;
  const slug = ctx.org.slug;
  const requestId = z.guid().safeParse(sp.demande).data;
  const base = () => { const s = ctx.db.from("email_messages").select("*, quote_requests(id, reference)").eq("org_id", ctx.org.id); return requestId ? s.eq("request_id", requestId) : s; };
  const [pendingRes, listRes, reqRes, fields] = await Promise.all([
    base().eq("review_status", "pending").order("occurred_at"), base().neq("subject", "").neq("review_status", "pending").order("occurred_at", { ascending: false }).limit(100),
    ctx.db.from("quote_requests").select("id, reference, email_norm, companies(name), contacts(name, email)").eq("org_id", ctx.org.id).order("created_at", { ascending: false }).limit(200), loadFields(ctx.db, ctx.org.id, null),
  ]);
  const pending = must(pendingRes), list = must(listRes), requests = must(reqRes);
  const current = requests.find((r) => r.id === requestId);
  const write = atLeast(ctx.role, "member");
  const label = (r: (typeof requests)[number]) => `${r.reference} · ${r.companies?.name ?? r.contacts?.name ?? "Prospect"}`;
  const guess = (m: Row<"email_messages">) => m.request_id ?? requests.find((r) => (m.subject + m.body_text).includes(r.reference))?.id ?? requests.find((r) => r.email_norm === m.from_email)?.id ?? "";

  return (
    <>
      <PageHeader title="Communications" description={current ? <>Échanges de la demande <Link className="text-primary underline" href={`/app/${slug}/demandes/${current.id}`}>{label(current)}</Link>. <Link className="underline" href={`/app/${slug}/communications`}>Tout afficher</Link></> : "Emails reçus et envoyés, rattachés aux demandes."} />
      {!ctx.org.is_demo && !emailIsLive() ? <Notice tone="violet" className="mb-5">Mode simulation : aucun service d&apos;envoi n&apos;est configuré, les emails sont enregistrés sans partir.</Notice> : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {pending.length ? <Card title={`À valider (${pending.length})`} description="Un doute ou une décision du client : vérifiez avant que la demande soit mise à jour."><ul className="divide-y">{pending.map((m) => (
            <li key={m.id} id={`m-${m.id}`} className="scroll-mt-4 py-4 first:pt-0 last:pb-0">
              <p className="font-medium">{m.subject || "(sans objet)"}</p><p className="text-[13px] text-muted-foreground">{m.from_name ? `${m.from_name} · ` : ""}{m.from_email} · {formatShort(m.occurred_at)}</p>
              <p className="mt-2 max-h-48 overflow-y-auto rounded-md bg-muted p-3 whitespace-pre-wrap">{m.body_text}</p>
              <p className="mt-2 text-[13px]">{m.review_reason}. Proposition : {CLASSIFICATION_LABELS[m.classification as Classification]} (confiance {Math.round((m.confidence ?? 0) * 100)} %, {m.analyzer === "openai" ? "analyse IA" : "analyse par motifs"}).</p>
              {(m.extraction as unknown as ExtractedField[]).length ? <p className="text-[13px] text-muted-foreground">Repéré : {(m.extraction as unknown as ExtractedField[]).flatMap((e) => { const f = fields.find((x) => x.key === e.field); return f ? [`${f.label} ${displayValue(f, e.value)}`] : []; }).join(", ")}</p> : null}
              {write ? <div className="mt-3 flex flex-wrap items-start gap-2">
                <ActionForm action={reviewMessage} hidden={{ org: slug, id: m.id, decision: "approve" }} className="flex flex-wrap gap-2"><Select name="classification" defaultValue={m.classification ?? "quote_reply"} aria-label="Type de message" className="w-auto">{CLASSIFICATIONS.filter((c) => c !== "other").map((c) => <option key={c} value={c}>{CLASSIFICATION_LABELS[c]}</option>)}</Select><Select name="request_id" defaultValue={guess(m)} aria-label="Demande concernée" className="w-auto max-w-64"><option value="">Nouvelle demande</option>{requests.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}</Select><Submit>Confirmer</Submit></ActionForm>
                <ActionForm action={reviewMessage} hidden={{ org: slug, id: m.id, decision: "dismiss", classification: "other" }}><Submit variant="outline">Écarter</Submit></ActionForm></div> : null}
            </li>))}</ul></Card> : null}
          <Card title="Messages">{list.length ? <ul className="divide-y">{list.map((m) => (
            <li key={m.id} id={`m-${m.id}`} className="scroll-mt-4 py-3 first:pt-0 last:pb-0"><details open={list.length === 1}><summary className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0"><span className="block font-medium">{m.subject}</span><span className="text-[13px] text-muted-foreground">{m.direction === "inbound" ? `Reçu de ${m.from_name || m.from_email}` : `À ${m.to_email}`} · {formatShort(m.occurred_at)}</span></span><span className="flex gap-1">{m.classification && m.direction === "inbound" ? <Badge>{CLASSIFICATION_LABELS[m.classification as Classification]}</Badge> : null}<MessageBadge status={m.status} /></span></summary>
              <p className="mt-3 rounded-md bg-muted p-3 break-words whitespace-pre-wrap">{m.body_text}</p>{m.error ? <p className="mt-2 text-destructive">{m.error}</p> : null}{m.quote_requests ? <p className="mt-2 text-[13px]"><Link className="text-primary underline" href={`/app/${slug}/demandes/${m.quote_requests.id}`}>Demande {m.quote_requests.reference}</Link></p> : null}</details></li>))}</ul> : <Empty title="Aucun message">Les emails liés à vos demandes apparaîtront ici.</Empty>}</Card>
        </div>
        <div className="space-y-5">
          {current && write ? <Card title="Écrire au prospect" description={current.contacts?.email ?? "Aucune adresse email"}><ActionForm action={replyToRequest} hidden={{ org: slug, request_id: current.id }} resetOnSuccess className="space-y-3"><Field label="Objet"><Input name="subject" required defaultValue={`Votre demande ${current.reference}`} /></Field><Field label="Message"><Textarea name="body" required className="min-h-32" /></Field><Submit disabled={!current.contacts?.email}>{ctx.org.is_demo ? "Simuler l'envoi" : "Envoyer"}</Submit></ActionForm></Card> : null}
          {ctx.org.is_demo && write ? <Card title="Simuler un email reçu" description="Pour montrer le traitement sans connecter de boîte email."><ActionForm action={simulateIncoming} hidden={{ org: slug }} className="space-y-3">
            <Field label="Nom"><Input name="from_name" defaultValue="Nadia Exemple" /></Field><Field label="Email"><Input name="from_email" type="email" required defaultValue={current?.contacts?.email ?? "nadia@boutique-exemple.invalid"} /></Field><Field label="Objet"><Input name="subject" defaultValue={current ? `Re: ${current.reference}` : "Demande de devis"} /></Field>
            <Field label="Message"><Textarea name="body" required className="min-h-32" defaultValue={current ? "Bonjour, bon pour accord. Merci." : "Bonjour,\nPouvez-vous me faire un devis pour le nettoyage de nos bureaux de 180 m² à Meaux (77100), une fois par semaine ?\nMerci, Nadia"} /></Field><Submit variant="outline">Simuler la réception</Submit></ActionForm></Card> : null}
        </div>
      </div>
    </>
  );
}
