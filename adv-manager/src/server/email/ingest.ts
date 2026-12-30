import "server-only";
import type { Json } from "@/lib/database.types";
import { stripQuotedText, toAnswers, type Analysis, type Classification, type ExtractedField } from "@/core/extraction";
import type { Answers, FieldDef } from "@/core/types";
import { analyzeText } from "../ai/analyze";
import type { Org } from "../context";
import { UserError } from "../errors";
import { cleanName, MAX_BYTES, MAX_FILES, MIME_TYPES, newPath, upload } from "../files";
import { createRequest, loadFields } from "../requests";
import { check, must, type Db, type Row } from "../supabase";
import type { IncomingEmail } from "./mailboxes";

const CONFIDENT = 0.8;
export type IngestResult = { outcome: "duplicate" | "ignored" | "created" | "linked" | "review"; messageId?: string; requestId?: string | null };
type Fetcher = (attachmentId: string) => Promise<Buffer>;

/** Rattachement à une demande : conversation connue, en-têtes de réponse, référence citée, puis contact. */
async function match(db: Db, orgId: string, m: IncomingEmail): Promise<{ requestId: string | null; quoteId: string | null; contactId: string | null; certain: boolean; ambiguous: boolean }> {
  const contact = (await db.from("contacts").select("id").eq("org_id", orgId).eq("email", m.from.email).maybeSingle()).data;
  const none = { requestId: null, quoteId: null, contactId: contact?.id ?? null, certain: false, ambiguous: false };
  const withQuote = async (requestId: string, certain: boolean) => {
    const q = (await db.from("quotes").select("id").eq("org_id", orgId).eq("request_id", requestId).in("status", ["sent", "accepted", "refused"]).order("sent_at", { ascending: false }).limit(1).maybeSingle()).data;
    return { ...none, requestId, quoteId: q?.id ?? null, certain };
  };
  const thread = (await db.from("email_threads").select("request_id").eq("org_id", orgId).eq("provider", m.provider).eq("provider_thread_id", m.threadId).maybeSingle()).data;
  if (thread?.request_id) return withQuote(thread.request_id, true);
  if (m.references.length) {
    const ref = (await db.from("email_messages").select("request_id").eq("org_id", orgId).in("rfc_message_id", m.references).not("request_id", "is", null).limit(1).maybeSingle()).data;
    if (ref?.request_id) return withQuote(ref.request_id, true);
  }
  // Une référence citée ne suffit que si l'expéditeur est bien le contact concerné.
  const refs = `${m.subject}\n${m.body}`.match(/\b(DEV|DEM)-\d{4}-\d{4,}\b/g);
  if (refs) {
    const dev = refs.find((r) => r.startsWith("DEV")), dem = refs.find((r) => r.startsWith("DEM"));
    const q = dev ? (await db.from("quotes").select("request_id, contact_id").eq("org_id", orgId).eq("number", dev).maybeSingle()).data : null;
    const r = !q && dem ? (await db.from("quote_requests").select("id, contact_id").eq("org_id", orgId).eq("reference", dem).maybeSingle()).data : null;
    const requestId = q?.request_id ?? r?.id;
    if (requestId) return withQuote(requestId, contact !== null && (q?.contact_id ?? r?.contact_id) === contact.id);
  }
  if (contact) {
    const open = must(await db.from("quote_requests").select("id").eq("org_id", orgId).eq("contact_id", contact.id).not("status", "in", "(accepted,refused)").order("created_at", { ascending: false }).limit(2));
    if (open.length === 1) return withQuote(open[0].id, true);
    if (open.length > 1) return { ...none, ambiguous: true };
  }
  return none;
}

/** Point d'entrée unique des emails reçus : Gmail, Outlook et simulation suivent le même chemin. */
export async function ingestEmail(db: Db, org: Org, m: IncomingEmail, fetchFile?: Fetcher): Promise<IngestResult> {
  const known = await db.from("email_messages").select("id").eq("org_id", org.id).eq("provider", m.provider).eq("provider_message_id", m.id).maybeSingle();
  if (known.data) return { outcome: "duplicate" };

  const fields = await loadFields(db, org.id, null);
  const body = stripQuotedText(m.body).slice(0, 20_000);
  const link = await match(db, org.id, m);
  const a = await analyzeText({ subject: m.subject, body, fields, inQuoteThread: Boolean(link.quoteId), useAi: org.settings.ai_enabled });

  const unrelated = a.classification === "other" && a.confidence >= CONFIDENT && !link.requestId && !link.ambiguous;
  let review: string | null = null;
  if (!unrelated) {
    if (link.ambiguous) review = "Plusieurs demandes ouvertes pour ce contact";
    else if (link.requestId && !link.certain) review = "Référence citée par un expéditeur inconnu";
    else if (a.confidence < CONFIDENT) review = "Classement incertain";
    else if (link.requestId && ["acceptance", "refusal", "modification"].includes(a.classification)) review = "Décision du prospect à confirmer";
    else if (link.requestId && a.fields.length) review = "Informations complémentaires à confirmer";
    else if (!link.requestId && a.classification !== "quote_request") review = "Message sans demande associée";
  }

  const thread = must(await db.from("email_threads").upsert({
    org_id: org.id, provider: m.provider, provider_thread_id: m.threadId, subject: unrelated ? "" : m.subject.slice(0, 300), last_message_at: m.receivedAt,
    ...(link.requestId && link.certain ? { request_id: link.requestId } : {}), contact_id: link.contactId,
  }, { onConflict: "org_id,provider,provider_thread_id" }).select("id").single());

  // Un message étranger à l'activité commerciale n'est pas conservé : seul son identifiant l'est, pour ne pas le relire.
  const inserted = await db.from("email_messages").insert({
    org_id: org.id, thread_id: thread.id, provider: m.provider, provider_message_id: m.id, rfc_message_id: m.rfcMessageId, direction: "inbound", status: "received",
    from_email: unrelated ? "" : m.from.email, from_name: unrelated ? "" : m.from.name.slice(0, 200), to_email: unrelated ? "" : m.to,
    subject: unrelated ? "" : m.subject.slice(0, 500), body_text: unrelated ? "" : body, classification: a.classification, confidence: a.confidence, analyzer: a.analyzer,
    extraction: (unrelated ? [] : a.fields) as unknown as NonNullable<Json>, review_status: review ? "pending" : "none", review_reason: review,
    request_id: link.certain ? link.requestId : null, quote_id: link.certain ? link.quoteId : null, occurred_at: m.receivedAt,
  }).select("*").maybeSingle();
  if (inserted.error?.code === "23505") return { outcome: "duplicate" };
  const msg = must(inserted);
  if (unrelated) return { outcome: "ignored" };

  if (fetchFile) await saveAttachments(db, org, m, msg.id, link.certain ? link.requestId : null, fetchFile);
  if (link.certain && link.requestId && a.fields.length) await addSuggestions(db, org.id, link.requestId, a.fields, "email");
  if (review) return { outcome: "review", messageId: msg.id, requestId: link.requestId };
  if (link.requestId) return { outcome: "linked", messageId: msg.id, requestId: link.requestId };
  return { outcome: "created", messageId: msg.id, requestId: await requestFromEmail(db, org, msg, fields) };
}

export async function requestFromEmail(db: Db, org: Org, msg: Row<"email_messages">, fields: FieldDef[]): Promise<string> {
  const answers: Answers = toAnswers(msg.extraction as unknown as Analysis["fields"]);
  const set = (role: FieldDef["role"], v: string) => { const f = fields.find((x) => x.role === role); if (f && v && answers[f.key] === undefined) answers[f.key] = v; };
  // Données certaines : l'en-tête du message. L'expéditeur est l'interlocuteur à qui répondre.
  const emailField = fields.find((f) => f.role === "contact_email");
  if (emailField && msg.from_email) answers[emailField.key] = msg.from_email;
  set("contact_name", msg.from_name);
  set("description", msg.body_text.slice(0, 5000));
  const formId = (await db.from("forms").select("id").eq("org_id", org.id).eq("is_default", true).maybeSingle()).data?.id ?? null;
  const { request } = await createRequest(db, org, { formId, source: "email", answers, idempotencyKey: `email:${msg.id}` });
  check(await db.from("email_messages").update({ request_id: request.id }).eq("id", msg.id));
  check(await db.from("email_threads").update({ request_id: request.id, contact_id: request.contact_id }).eq("id", msg.thread_id));
  check(await db.from("attachments").update({ request_id: request.id }).eq("org_id", org.id).eq("message_id", msg.id));
  return request.id;
}

export interface Suggestion extends ExtractedField { source: "email" | "description" | "document" }
/** Ajoute des valeurs lues par l'analyse, uniquement pour les champs encore vides. */
export async function addSuggestions(db: Db, orgId: string, requestId: string, found: ExtractedField[], source: Suggestion["source"]) {
  const r = must(await db.from("quote_requests").select("answers, suggestions").eq("org_id", orgId).eq("id", requestId).maybeSingle());
  const answers = r.answers as Answers;
  const list = r.suggestions as unknown as Suggestion[];
  const fresh = found.filter((f) => (answers[f.field] === undefined || answers[f.field] === null) && !list.some((s) => s.field === f.field && String(s.value) === String(f.value)));
  if (fresh.length) check(await db.from("quote_requests").update({ suggestions: [...list, ...fresh.map((f) => ({ ...f, source }))] as unknown as NonNullable<Json> }).eq("org_id", orgId).eq("id", requestId));
  return fresh.length;
}

async function saveAttachments(db: Db, org: Org, m: IncomingEmail, messageId: string, requestId: string | null, fetchFile: Fetcher) {
  for (const f of m.attachments.filter((x) => MIME_TYPES[x.mime] && x.size > 0 && x.size <= MAX_BYTES).slice(0, MAX_FILES)) {
    try {
      const data = await fetchFile(f.id);
      const path = newPath(org.id, f.mime);
      await upload(path, data, f.mime);
      check(await db.from("attachments").insert({ org_id: org.id, message_id: messageId, request_id: requestId, storage_path: path, filename: cleanName(f.filename), mime_type: f.mime, size_bytes: data.length, status: "ready" }));
    } catch (e) { console.error("Pièce jointe non récupérée", e instanceof Error ? e.message : e); }
  }
}

/** Applique la décision d'un utilisateur sur un message en attente. */
export async function applyReview(db: Db, userDb: Db, org: Org, userId: string, messageId: string, input: { decision: "approve" | "dismiss"; classification: Classification; requestId: string | null }) {
  const msg = must(await db.from("email_messages").select("*").eq("org_id", org.id).eq("id", messageId).eq("review_status", "pending").maybeSingle());
  const close = (status: "approved" | "dismissed", patch: Partial<Row<"email_messages">> = {}) =>
    db.from("email_messages").update({ review_status: status, reviewed_by: userId, ...patch }).eq("id", msg.id).eq("review_status", "pending");
  if (input.decision === "dismiss") { check(await close("dismissed")); return null; }

  if (input.classification === "quote_request" && !input.requestId) {
    const id = await requestFromEmail(db, org, msg, await loadFields(db, org.id, null));
    check(await close("approved", { classification: "quote_request" }));
    return id;
  }
  if (!input.requestId) throw new UserError("Choisissez la demande concernée.");
  const r = must(await db.from("quote_requests").select("id, contact_id").eq("org_id", org.id).eq("id", input.requestId).maybeSingle());
  const quote = (await db.from("quotes").select("id").eq("org_id", org.id).eq("request_id", r.id).eq("status", "sent").order("sent_at", { ascending: false }).limit(1).maybeSingle()).data;
  if (input.classification === "acceptance" || input.classification === "refusal") {
    if (!quote) throw new UserError("Cette demande n'a aucun devis envoyé en attente de réponse.");
    // Avec les droits de l'utilisateur : la décision est journalisée à son nom.
    must(await userDb.from("quotes").update({ status: input.classification === "acceptance" ? "accepted" : "refused", decision_source: "email" }).eq("id", quote.id).eq("status", "sent").select("id").maybeSingle());
  }
  check(await db.from("email_threads").update({ request_id: r.id, contact_id: r.contact_id }).eq("id", msg.thread_id));
  check(await db.from("attachments").update({ request_id: r.id }).eq("org_id", org.id).eq("message_id", msg.id));
  check(await close("approved", { classification: input.classification, request_id: r.id, quote_id: quote?.id ?? msg.quote_id }));
  await addSuggestions(db, org.id, r.id, msg.extraction as unknown as ExtractedField[], "email");
  return r.id;
}
