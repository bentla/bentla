import "server-only";
import { stopReason, planAttempts, renderTemplate, WORKFLOW_INFO, type WorkflowKey } from "@/core/workflows";
import { euro } from "@/core/pricing";
import { formatDate, formatDateTime } from "@/core/slots";
import { STATUS_LABELS } from "@/core/labels";
import type { QuoteStatus, RequestStatus } from "@/core/types";
import { parseOrg, type Org } from "./context";
import { env } from "./env";
import { sendEmail } from "./email/send";
import { appLink, completeLink, quoteLink, unsubscribeLink } from "./links";
import { loadFields, missingLabels } from "./requests";
import { adminClient, check, must, type Db, type Row, type Tables } from "./supabase";

type Run = Row<"workflow_runs">;
const iso = (ms: number) => new Date(ms).toISOString();
export const PERIOD_SUFFIX: Record<string, string> = { month: " HT par mois", once: " HT" };
export const quoteAmount = (q: { subtotal_cents: number; discount_cents: number; billing_period: string }) => euro(q.subtotal_cents - q.discount_cents) + PERIOD_SUFFIX[q.billing_period];

/** Crée les exécutions à venir. Idempotent : la clé d'unicité empêche tout doublon. */
export async function planRuns(db: Db, orgId?: string): Promise<number> {
  let sel = db.from("workflows").select("*").eq("enabled", true);
  if (orgId) sel = sel.eq("org_id", orgId);
  let created = 0;
  for (const w of must(await sel)) {
    const key = w.key as WorkflowKey;
    const rows: Tables["workflow_runs"]["Insert"][] = [];
    const add = (entity: string, anchor: string, refs: Partial<Tables["workflow_runs"]["Insert"]>) => {
      for (const a of planAttempts({ ...w, key }, new Date(anchor))) {
        rows.push({ org_id: w.org_id, workflow_id: w.id, workflow_key: key, attempt: a.attempt, scheduled_for: a.at.toISOString(), dedupe_key: `${key}:${entity}:${a.attempt}`, ...refs });
      }
    };
    const since = iso(Date.now() - 120 * 864e5);
    // La date de l'événement fait partie de la clé : un nouveau passage par le même statut ouvre un nouveau cycle.
    const stamp = (s: string | null) => Math.floor(Date.parse(s ?? "") / 1000).toString(36);
    if (key === "request_confirmation") {
      for (const r of must(await db.from("quote_requests").select("id, created_at, contact_id").eq("org_id", w.org_id).neq("source", "manual").gte("created_at", w.enabled_at ?? since).limit(1000)))
        add(r.id, r.created_at, { request_id: r.id, contact_id: r.contact_id });
    } else if (key === "missing_info" || key === "untreated_alert") {
      const statuses = key === "missing_info" ? ["missing_info"] : ["new", "qualified", "visit_to_schedule", "quote_to_prepare"];
      for (const r of must(await db.from("quote_requests").select("id, status_changed_at, contact_id").eq("org_id", w.org_id).in("status", statuses).gte("status_changed_at", since).limit(1000)))
        add(`${r.id}:${stamp(r.status_changed_at)}`, r.status_changed_at, { request_id: r.id, contact_id: key === "missing_info" ? r.contact_id : null });
    } else if (key === "quote_followup") {
      for (const q of must(await db.from("quotes").select("id, version, sent_at, request_id, contact_id").eq("org_id", w.org_id).eq("status", "sent").gte("sent_at", since).limit(1000)))
        add(`${q.id}:v${q.version}`, q.sent_at!, { quote_id: q.id, request_id: q.request_id, contact_id: q.contact_id });
    } else if (key === "contract_renewal") {
      for (const q of must(await db.from("quotes").select("id, contract_end_date, request_id, contact_id").eq("org_id", w.org_id).eq("status", "accepted").gte("contract_end_date", iso(Date.now()).slice(0, 10)).limit(1000)))
        add(`${q.id}:${q.contract_end_date}`, `${q.contract_end_date}T08:00:00Z`, { quote_id: q.id, request_id: q.request_id, contact_id: q.contact_id });
    } else {
      for (const a of must(await db.from("appointments").select("id, starts_at, confirmed_at, request_id, contact_id").eq("org_id", w.org_id).eq("status", "confirmed").gte("starts_at", iso(Date.now())).limit(1000))) {
        add(`${a.id}:${stamp(a.starts_at)}`, key === "appointment_reminder" ? a.starts_at! : a.confirmed_at!, { appointment_id: a.id, request_id: a.request_id, contact_id: a.contact_id });
      }
    }
    if (rows.length) created += must(await db.from("workflow_runs").upsert(rows, { onConflict: "org_id,dedupe_key", ignoreDuplicates: true }).select("id")).length;
  }
  return created;
}

async function loadRun(db: Db, run: Run) {
  const one = async <T extends "quote_requests" | "quotes" | "appointments" | "contacts" | "workflows">(table: T, id: string | null) =>
    id ? ((await db.from(table).select("*").eq("org_id" as never, run.org_id as never).eq("id" as never, id as never).maybeSingle()).data as Row<T> | null) : null;
  const [request, quote, appointment, contact, workflow] = await Promise.all([
    one("quote_requests", run.request_id), one("quotes", run.quote_id), one("appointments", run.appointment_id), one("contacts", run.contact_id), one("workflows", run.workflow_id),
  ]);
  return { request, quote, appointment, contact, workflow };
}
type Loaded = Awaited<ReturnType<typeof loadRun>>;

async function repliedSince(db: Db, run: Run, l: Loaded): Promise<boolean> {
  const since = run.workflow_key === "quote_followup" ? l.quote?.sent_at : run.workflow_key === "missing_info" ? l.request?.status_changed_at : run.created_at;
  if (!since) return false;
  const q = () => db.from("email_messages").select("id").eq("org_id", run.org_id).eq("direction", "inbound").gt("occurred_at", since).limit(1);
  const [a, b] = await Promise.all([
    run.request_id ? q().eq("request_id", run.request_id) : null,
    // Même un message pas encore rattaché suspend la relance.
    l.contact?.email ? q().eq("from_email", l.contact.email).neq("review_status", "dismissed") : null,
  ]);
  return Boolean(a?.data?.length || b?.data?.length);
}

export async function composeRun(db: Db, org: Org, run: Run, l: Loaded) {
  const key = run.workflow_key as WorkflowKey;
  const info = WORKFLOW_INFO[key];
  const tpl = must(await db.from("email_templates").select("subject, body").eq("org_id", org.id).eq("key", key).maybeSingle());
  const service = l.request?.service_id ? (await db.from("services").select("name").eq("id", l.request.service_id).maybeSingle()).data?.name : undefined;
  const vars = {
    contact: l.contact?.name || (info.internal ? "contact non renseigné" : ""), entreprise: org.name, signature: org.settings.legal_name || org.name,
    reference: l.request?.reference ?? "", prestation: service ?? "prestation à préciser", statut: l.request ? STATUS_LABELS[l.request.status as RequestStatus] : "",
    ...(key === "missing_info" && l.request ? { informations: missingLabels(await loadFields(db, org.id, l.request.form_id), l.request).join(", ").toLowerCase(), lien: completeLink(l.request.id) } : {}),
    ...(key === "untreated_alert" && l.request ? { lien: appLink(org.slug, `/demandes/${l.request.id}`) } : {}),
    ...(l.quote ? { numero_devis: l.quote.number, montant: quoteAmount(l.quote), validite: l.quote.valid_until ? formatDate(l.quote.valid_until) : "", echeance: l.quote.contract_end_date ? formatDate(l.quote.contract_end_date) : "" } : {}),
    ...(l.quote && key === "quote_followup" ? { lien: quoteLink(l.quote.id, l.quote.version) } : {}),
    ...(l.appointment ? { date_rdv: l.appointment.starts_at ? formatDateTime(l.appointment.starts_at) : "", lieu: l.appointment.location } : {}),
  };
  const subject = renderTemplate(tpl.subject, vars), body = renderTemplate(tpl.body, vars);
  const unknown = [...new Set([...subject.unknown, ...body.unknown])];
  return {
    to: info.internal ? org.settings.notification_email : l.contact?.email ?? "", subject: subject.text, body: body.text, unknown,
    unsubscribeUrl: info.marketing && l.contact ? unsubscribeLink(l.contact.id) : undefined,
  };
}

export interface RunOutcome { id: string; workflow: string; status: string; detail: string | null }
async function executeRun(db: Db, org: Org, run: Run): Promise<RunOutcome> {
  const finish = async (status: string, patch: Partial<Run> = {}): Promise<RunOutcome> => {
    check(await db.from("workflow_runs").update({ status, claimed_at: null, ...patch }).eq("id", run.id).eq("status", "processing"));
    return { id: run.id, workflow: run.workflow_key, status, detail: patch.stop_reason ?? patch.error ?? null };
  };
  try {
    const l = await loadRun(db, run);
    const key = run.workflow_key as WorkflowKey;
    const stop = stopReason({
      key, now: new Date(), workflowEnabled: l.workflow?.enabled ?? false, request: l.request as { status: RequestStatus } | null,
      quote: l.quote as { status: QuoteStatus; valid_until: string | null; contract_end_date: string | null } | null,
      appointment: l.appointment, contact: l.contact, repliedSince: WORKFLOW_INFO[key].marketing ? await repliedSince(db, run, l) : false,
    });
    if (stop) return finish("cancelled", { stop_reason: stop });
    if (l.workflow!.approval_required && !run.approved) return finish("awaiting_approval", { tries: 0 });

    const mail = await composeRun(db, org, run, l);
    if (!mail.to) return finish("failed", { error: "Aucune adresse de destination : renseignez l'email d'alerte dans les paramètres." });
    if (mail.unknown.length) return finish("failed", { error: `Variable inconnue dans le modèle : ${mail.unknown.join(", ")}` });
    const res = await sendEmail(db, org, {
      to: mail.to, subject: mail.subject, body: mail.body, unsubscribeUrl: mail.unsubscribeUrl, runId: run.id, templateKey: key,
      requestId: run.request_id, quoteId: run.quote_id, contactId: run.contact_id, simulate: l.workflow!.mode !== "live",
    });
    if (res.status === "failed") return run.tries < 3 ? finish("scheduled", { scheduled_for: iso(Date.now() + run.tries * 15 * 60_000), error: res.error }) : finish("failed", { error: res.error });
    const out = await finish(res.status, { executed_at: iso(Date.now()), error: null });
    if (key === "quote_followup" && run.request_id && (res.status === "sent" || org.is_demo)) await db.from("quote_requests").update({ status: "awaiting_reply" }).eq("id", run.request_id).eq("status", "quote_sent");
    // Après une interruption, plusieurs relances peuvent être dues : on garde l'écart prévu entre deux messages.
    const next = Date.now() + l.workflow!.repeat_hours * 3600_000;
    const prefix = run.dedupe_key.slice(0, run.dedupe_key.lastIndexOf(":") + 1);
    const later = must(await db.from("workflow_runs").select("id, attempt").eq("org_id", run.org_id).in("dedupe_key", Array.from({ length: 10 }, (_, i) => `${prefix}${i + 1}`)).eq("status", "scheduled").gt("attempt", run.attempt).lt("scheduled_for", iso(next)).order("attempt"));
    for (const [i, x] of later.entries()) check(await db.from("workflow_runs").update({ scheduled_for: iso(next + i * l.workflow!.repeat_hours * 3600_000) }).eq("id", x.id));
    return out;
  } catch (e) {
    console.error("Exécution en échec", run.id, e);
    return finish(run.tries < 3 ? "scheduled" : "failed", { error: "Erreur technique", scheduled_for: iso(Date.now() + 15 * 60_000) });
  }
}

/** Planifie puis exécute ce qui est dû. Appelable en parallèle sans risque de double envoi. */
export async function tick(orgId?: string): Promise<{ planned: number; results: RunOutcome[] }> {
  const db = adminClient();
  const planned = await planRuns(db, orgId);
  const results: RunOutcome[] = [];
  const orgs = new Map<string, Org>();
  const seen = new Set<string>();
  const runs = must(await db.rpc("claim_workflow_runs", { p_org: (orgId ?? null) as string, p_limit: 50 })).sort((a, b) => a.attempt - b.attempt);
  for (const run of runs) {
    const cycle = run.org_id + run.dedupe_key.slice(0, run.dedupe_key.lastIndexOf(":"));
    if (seen.has(cycle)) { // Deux relances dues pour le même devis : une seule part maintenant.
      const w = must(await db.from("workflows").select("repeat_hours").eq("id", run.workflow_id).single());
      check(await db.from("workflow_runs").update({ status: "scheduled", claimed_at: null, tries: 0, scheduled_for: iso(Date.now() + w.repeat_hours * 3600_000 * (run.attempt - 1)) }).eq("id", run.id));
      continue;
    }
    seen.add(cycle);
    if (!orgs.has(run.org_id)) orgs.set(run.org_id, parseOrg(must(await db.from("organizations").select("*").eq("id", run.org_id).single())));
    results.push(await executeRun(db, orgs.get(run.org_id)!, run));
  }
  return { planned, results };
}

export async function previewRun(db: Db, org: Org, run: Run) {
  return composeRun(db, org, run, await loadRun(db, run));
}

/**
 * Signale un événement à n8n. Sans n8n, ou s'il ne répond pas, l'orchestrateur intégré prend le relais ;
 * les exécutions étant réservées une à une, un double déclenchement reste sans effet.
 */
export async function emitEvent(orgId: string, event: string): Promise<void> {
  const { N8N_EVENTS_URL, N8N_EVENTS_TOKEN } = env();
  if (N8N_EVENTS_URL) {
    try {
      const res = await fetch(N8N_EVENTS_URL, { method: "POST", headers: { "Content-Type": "application/json", "X-ADV-Token": N8N_EVENTS_TOKEN ?? "" }, body: JSON.stringify({ event, org_id: orgId }), signal: AbortSignal.timeout(5000) });
      if (res.ok) return;
      console.error("n8n a répondu", res.status);
    } catch (e) { console.error("n8n injoignable", e instanceof Error ? e.message : e); }
  }
  try { await tick(orgId); } catch (e) { console.error("Orchestrateur intégré", e); }
}
