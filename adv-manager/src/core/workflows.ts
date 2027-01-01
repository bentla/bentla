import type { QuoteStatus, RequestStatus } from "./types";

export const WORKFLOW_KEYS = ["request_confirmation", "missing_info", "untreated_alert", "quote_followup", "appointment_confirmation", "appointment_reminder", "contract_renewal"] as const;
export type WorkflowKey = (typeof WORKFLOW_KEYS)[number];

export const WORKFLOW_INFO: Record<WorkflowKey, { name: string; description: string; delayLabel: string; before?: boolean; internal?: boolean; marketing?: boolean; repeatable?: boolean }> = {
  request_confirmation: { name: "Accusé de réception", description: "Confirme au prospect que sa demande est bien arrivée.", delayLabel: "Délai après réception" },
  missing_info: { name: "Informations manquantes", description: "Demande au prospect de compléter sa demande grâce à un lien personnel.", delayLabel: "Délai après détection", marketing: true, repeatable: true },
  untreated_alert: { name: "Alerte demande non traitée", description: "Prévient un responsable quand une demande n'avance plus.", delayLabel: "Délai sans changement de statut", internal: true, repeatable: true },
  quote_followup: { name: "Relance de devis", description: "Relance le prospect tant que le devis envoyé reste sans réponse.", delayLabel: "Délai après envoi du devis", marketing: true, repeatable: true },
  appointment_confirmation: { name: "Confirmation de rendez-vous", description: "Confirme la date et le lieu de la visite technique.", delayLabel: "Délai après réservation" },
  appointment_reminder: { name: "Rappel de rendez-vous", description: "Rappelle la visite technique au prospect.", delayLabel: "Délai avant le rendez-vous", before: true },
  contract_renewal: { name: "Contrat arrivant à échéance", description: "Propose un échange avant la fin d'un contrat accepté.", delayLabel: "Délai avant l'échéance", before: true, marketing: true },
};

export interface WorkflowConfig { key: WorkflowKey; delay_hours: number; repeat_hours: number; max_attempts: number; enabled_at: string | null }
const H = 3600_000;

/**
 * Dates d'exécution à partir d'un événement. Les échéances antérieures à l'activation sont ignorées :
 * activer une relance ne doit pas écrire d'un coup à tous les anciens prospects.
 */
export function planAttempts(w: WorkflowConfig, anchor: Date): { attempt: number; at: Date }[] {
  if (!w.enabled_at) return [];
  const since = Date.parse(w.enabled_at);
  const info = WORKFLOW_INFO[w.key];
  const n = info.repeatable ? w.max_attempts : 1;
  const out: { attempt: number; at: Date }[] = [];
  for (let i = 0; i < n; i++) {
    const at = info.before ? anchor.getTime() - w.delay_hours * H : anchor.getTime() + (w.delay_hours + i * w.repeat_hours) * H;
    if (at >= since) out.push({ attempt: i + 1, at: new Date(at) });
  }
  return out;
}

export interface RunContext {
  key: WorkflowKey;
  now: Date;
  workflowEnabled: boolean;
  request?: { status: RequestStatus } | null;
  quote?: { status: QuoteStatus; valid_until: string | null; contract_end_date: string | null } | null;
  appointment?: { status: string; starts_at: string | null } | null;
  contact?: { email: string | null; unsubscribed_at: string | null; erased_at: string | null } | null;
  /** Une réponse du prospect est arrivée après l'événement déclencheur. */
  repliedSince?: boolean;
}

/** Motif d'arrêt, réévalué juste avant chaque envoi. null : l'envoi est autorisé. */
export function stopReason(c: RunContext): string | null {
  const info = WORKFLOW_INFO[c.key];
  if (!c.workflowEnabled) return "Automatisation désactivée";
  if (!info.internal) {
    if (!c.contact?.email || c.contact.erased_at) return "Contact sans adresse email";
    if (info.marketing && c.contact.unsubscribed_at) return "Contact désinscrit";
    if (info.marketing && c.repliedSince) return "Réponse reçue";
  }
  switch (c.key) {
    case "request_confirmation":
      return c.request ? null : "Demande introuvable";
    case "missing_info":
      return c.request?.status === "missing_info" ? null : "Statut incompatible";
    case "untreated_alert":
      return c.request && ["new", "qualified", "visit_to_schedule", "quote_to_prepare"].includes(c.request.status) ? null : "Demande déjà traitée";
    case "quote_followup":
      if (c.quote?.status !== "sent") return c.quote?.status === "accepted" ? "Devis accepté" : c.quote?.status === "refused" ? "Devis refusé" : "Statut incompatible";
      if (c.quote.valid_until && c.quote.valid_until < c.now.toISOString().slice(0, 10)) return "Devis expiré";
      return c.request && !["quote_sent", "awaiting_reply"].includes(c.request.status) ? "Statut incompatible" : null;
    case "appointment_confirmation":
    case "appointment_reminder":
      if (c.appointment?.status !== "confirmed") return "Rendez-vous annulé ou terminé";
      return !c.appointment.starts_at || Date.parse(c.appointment.starts_at) <= c.now.getTime() ? "Rendez-vous passé" : null;
    case "contract_renewal":
      if (c.quote?.status !== "accepted" || !c.quote.contract_end_date) return "Contrat inactif";
      return c.quote.contract_end_date < c.now.toISOString().slice(0, 10) ? "Échéance dépassée" : null;
  }
}

export const TEMPLATE_VARIABLES = ["contact", "entreprise", "reference", "prestation", "informations", "lien", "numero_devis", "montant", "validite", "date_rdv", "lieu", "echeance", "statut", "signature"] as const;
/** Remplace {{variable}}. Une variable inconnue est signalée au lieu d'être envoyée telle quelle au client. */
export function renderTemplate(text: string, vars: Partial<Record<(typeof TEMPLATE_VARIABLES)[number], string>>): { text: string; unknown: string[] } {
  const unknown: string[] = [];
  const out = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => {
    const v = (vars as Record<string, string | undefined>)[k];
    if (v === undefined) { unknown.push(k); return ""; }
    return v;
  });
  return { text: out, unknown };
}
