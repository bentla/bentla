import type { QuoteStatus, RequestStatus } from "./types";

export const STATUS_LABELS: Record<RequestStatus, string> = {
  new: "Nouvelle demande", missing_info: "Informations manquantes", qualified: "Demande qualifiée", visit_to_schedule: "Visite à planifier",
  quote_to_prepare: "Devis à préparer", quote_sent: "Devis envoyé", awaiting_reply: "En attente de réponse", accepted: "Accepté", refused: "Refusé",
};
export const QUOTE_LABELS: Record<QuoteStatus, string> = { draft: "Brouillon", approved: "Validé", sent: "Envoyé", accepted: "Accepté", refused: "Refusé", expired: "Expiré" };
export const APPOINTMENT_LABELS: Record<string, string> = { proposed: "Créneaux proposés", confirmed: "Confirmé", done: "Effectué", cancelled: "Annulé" };
export const RUN_LABELS: Record<string, string> = { scheduled: "Planifié", awaiting_approval: "À valider", processing: "En cours", sent: "Envoyé", simulated: "Simulé", cancelled: "Arrêté", failed: "Échec" };
export const MESSAGE_LABELS: Record<string, string> = { received: "Reçu", sending: "En cours d'envoi", sent: "Envoyé", simulated: "Simulé, non envoyé", delivered: "Distribué", bounced: "Adresse rejetée", failed: "Échec d'envoi" };
export const ROLE_LABELS: Record<string, string> = { owner: "Propriétaire", admin: "Responsable", member: "Membre", viewer: "Lecture seule" };
export const SOURCE_LABELS: Record<string, string> = { form: "Formulaire", email: "Email", manual: "Saisie manuelle" };
export const PERIOD_LABELS: Record<string, string> = { once: "Montant unique", month: "Montant mensuel" };
export const ACTION_LABELS: Record<string, string> = {
  "request.created": "Demande reçue", "request.status": "Statut modifié", "request.edited": "Réponses modifiées", "request.completed": "Demande complétée par le prospect", "request.note": "Note ajoutée",
  "quote.created": "Devis créé", "quote.approved": "Devis validé", "quote.sent": "Devis envoyé", "quote.accepted": "Devis accepté", "quote.refused": "Devis refusé", "quote.expired": "Devis expiré", "quote.draft": "Devis remis en brouillon",
  "appointment.proposed": "Créneaux de visite proposés", "appointment.confirmed": "Visite confirmée", "appointment.done": "Visite effectuée", "appointment.cancelled": "Visite annulée",
  "contact.unsubscribed": "Contact désinscrit", "contact.erased": "Données personnelles effacées", "contact.exported": "Données personnelles exportées",
  "membership.insert": "Membre ajouté", "membership.update": "Rôle modifié", "membership.delete": "Membre retiré", "workflow.enabled": "Automatisation activée", "workflow.disabled": "Automatisation désactivée",
  "integration.connected": "Intégration connectée", "integration.disconnected": "Intégration déconnectée", "organization.created": "Organisation créée", "settings.updated": "Paramètres modifiés", "email.reviewed": "Email traité",
};
