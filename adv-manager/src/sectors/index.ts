/**
 * Modèles sectoriels : uniquement des données. Aucun tarif, aucune zone, aucune règle commerciale n'est fourni,
 * chaque entreprise les saisit. Ajouter un secteur = ajouter une entrée dans SECTORS.
 */
import type { Condition, FieldDef, FieldOption, FieldRole, FieldType } from "@/core/types";
import type { WorkflowKey } from "@/core/workflows";

export interface SectorTemplate {
  sector: string;
  services: { key: string; name: string; keywords: string[]; requires_visit?: boolean }[];
  form: { name: string; title: string; intro: string; privacy_notice: string; steps: string[]; fields: Omit<FieldDef, "help" | "unit">[] };
  templates: { key: WorkflowKey | "quote_sent" | "visit_proposal"; subject: string; body: string }[];
  workflows: { key: WorkflowKey; delay_hours: number; repeat_hours?: number; max_attempts?: number }[];
  settings: object;
  qualification: { required_fields: string[]; urgent_within_days: number | null; urgent_keywords: string[] };
}

type Extra = { role?: FieldRole; required?: boolean; unit?: string; help?: string; options?: FieldOption[]; visible_if?: Condition[] };
const field = (step: number, key: string, label: string, type: FieldType, x: Extra = {}) => ({
  key, label, type, step, role: x.role ?? null, required: x.required ?? false, unit: x.unit ?? "", help: x.help ?? "", options: x.options ?? [], visible_if: x.visible_if ?? [],
});
const opts = (o: Record<string, string>): FieldOption[] => Object.entries(o).map(([value, label]) => ({ value, label }));
const when = (f: string, ...value: string[]): Condition[] => [{ field: f, op: "in", value }];

const FREQUENCIES = opts({ once: "Intervention ponctuelle", daily: "Tous les jours ouvrés", three_weekly: "3 fois par semaine", twice_weekly: "2 fois par semaine", weekly: "1 fois par semaine", biweekly: "1 fois toutes les 2 semaines", monthly: "1 fois par mois" });

const contactFields = (step: number) => [
  field(step, "company_name", "Nom de l'entreprise", "text", { role: "company_name" }),
  field(step, "contact_name", "Votre nom", "text", { role: "contact_name", required: true }),
  field(step, "contact_email", "Email", "email", { role: "contact_email", required: true }),
  field(step, "contact_phone", "Téléphone", "tel", { role: "contact_phone" }),
];
const place = (step: number, label = "Adresse d'intervention") => [
  field(step, "address", label, "text", { role: "address", required: true }),
  field(step, "postal_code", "Code postal", "text", { role: "postal_code", required: true }),
];
const closing = (step: number) => [
  field(step, "start_date", "Date de démarrage souhaitée", "date", { role: "start_date" }),
  field(step, "time_constraints", "Contraintes horaires", "text", { help: "Par exemple : avant 8 h ou après 19 h." }),
  field(step, "description", "Informations complémentaires", "textarea", { role: "description" }),
  field(step, "files", "Photos et documents", "files", { help: "Jusqu'à 5 fichiers de 10 Mo : photos, PDF, Word ou Excel." }),
];

const TEMPLATES: SectorTemplate["templates"] = [
  { key: "request_confirmation", subject: "Votre demande {{reference}} est bien reçue", body: "Bonjour {{contact}},\n\nNous avons bien reçu votre demande de devis ({{reference}}). Nous l'étudions et revenons vers vous.\n\n{{signature}}" },
  { key: "missing_info", subject: "Il nous manque quelques informations pour votre devis {{reference}}", body: "Bonjour {{contact}},\n\nPour préparer votre devis, il nous manque : {{informations}}.\n\nVous pouvez compléter votre demande ici :\n{{lien}}\n\n{{signature}}" },
  { key: "untreated_alert", subject: "Demande {{reference}} en attente de traitement", body: "La demande {{reference}} ({{contact}}, {{prestation}}) n'a pas avancé.\nStatut actuel : {{statut}}.\n\nOuvrir la demande :\n{{lien}}" },
  { key: "quote_sent", subject: "Votre devis {{numero_devis}}", body: "Bonjour {{contact}},\n\nVoici votre devis {{numero_devis}} d'un montant de {{montant}}, valable jusqu'au {{validite}}.\n\nVous pouvez le consulter, l'accepter ou le refuser en ligne :\n{{lien}}\n\n{{signature}}" },
  { key: "quote_followup", subject: "Votre devis {{numero_devis}}", body: "Bonjour {{contact}},\n\nAvez-vous pu regarder notre devis {{numero_devis}} ({{montant}}) ? Il est valable jusqu'au {{validite}}.\n\nPour le consulter ou nous donner votre réponse :\n{{lien}}\n\nUne question ou un point à ajuster ? Répondez simplement à cet email.\n\n{{signature}}" },
  { key: "visit_proposal", subject: "Choisissez un créneau pour la visite technique ({{reference}})", body: "Bonjour {{contact}},\n\nUne visite sur place est nécessaire pour établir votre devis. Choisissez le créneau qui vous convient :\n{{lien}}\n\n{{signature}}" },
  { key: "appointment_confirmation", subject: "Visite confirmée : {{date_rdv}}", body: "Bonjour {{contact}},\n\nVotre visite technique est confirmée.\nDate : {{date_rdv}}\nLieu : {{lieu}}\n\nPour la déplacer, répondez à cet email.\n\n{{signature}}" },
  { key: "appointment_reminder", subject: "Rappel : visite technique {{date_rdv}}", body: "Bonjour {{contact}},\n\nNous vous rappelons votre visite technique.\nDate : {{date_rdv}}\nLieu : {{lieu}}\n\n{{signature}}" },
  { key: "contract_renewal", subject: "Votre contrat arrive à échéance le {{echeance}}", body: "Bonjour {{contact}},\n\nVotre contrat ({{numero_devis}}) arrive à échéance le {{echeance}}. Souhaitez-vous que nous en parlions ?\n\nRépondez à cet email et nous conviendrons d'un moment.\n\n{{signature}}" },
];
const WORKFLOWS: SectorTemplate["workflows"] = [
  { key: "request_confirmation", delay_hours: 0 },
  { key: "missing_info", delay_hours: 4, repeat_hours: 72, max_attempts: 2 },
  { key: "untreated_alert", delay_hours: 24, repeat_hours: 24, max_attempts: 3 },
  { key: "quote_followup", delay_hours: 96, repeat_hours: 168, max_attempts: 3 },
  { key: "appointment_confirmation", delay_hours: 0 },
  { key: "appointment_reminder", delay_hours: 24 },
  { key: "contract_renewal", delay_hours: 1440 },
];

function sector(key: string, services: SectorTemplate["services"], steps: string[], fields: SectorTemplate["form"]["fields"], required: string[]): SectorTemplate {
  return {
    sector: key, services,
    form: {
      name: "Formulaire principal", title: "Demande de devis", intro: "Décrivez votre besoin, nous vous répondons avec une proposition adaptée.",
      privacy_notice: "Vos informations servent uniquement à traiter votre demande de devis. Vous pouvez demander leur suppression à tout moment.",
      steps, fields,
    },
    templates: TEMPLATES, workflows: WORKFLOWS, settings: {},
    qualification: { required_fields: required, urgent_within_days: 7, urgent_keywords: ["urgent", "urgence", "au plus vite", "dès que possible"] },
  };
}
const serviceField = (step: number, services: SectorTemplate["services"], label = "Type de prestation") =>
  field(step, "service", label, "select", { role: "service", required: true, options: services.map((s) => ({ value: s.key, label: s.name })) });

const cleaning = [
  { key: "office_cleaning", name: "Nettoyage de bureaux", keywords: ["bureaux", "bureau", "open space"] },
  { key: "common_areas", name: "Entretien de parties communes", keywords: ["parties communes", "copropriété", "immeuble", "cage d'escalier"] },
  { key: "window_cleaning", name: "Nettoyage de vitres", keywords: ["vitres", "vitrerie", "vitrine"] },
  { key: "end_of_works", name: "Nettoyage de fin de chantier", keywords: ["fin de chantier", "après travaux"] },
  { key: "deep_cleaning", name: "Remise en état", keywords: ["remise en état", "décapage", "grand ménage"] },
];
const transport = [
  { key: "delivery", name: "Livraison ponctuelle", keywords: ["livraison", "coursier"] },
  { key: "regular_route", name: "Tournée régulière", keywords: ["tournée", "navette"] },
  { key: "pallet", name: "Transport de palettes", keywords: ["palette", "palettes"] },
];
const construction = [
  { key: "renovation", name: "Rénovation intérieure", keywords: ["rénovation", "rénover"], requires_visit: true },
  { key: "painting", name: "Peinture", keywords: ["peinture", "repeindre"] },
  { key: "masonry", name: "Maçonnerie", keywords: ["maçonnerie", "mur", "dalle"], requires_visit: true },
];
const moving = [
  { key: "home_move", name: "Déménagement de particulier", keywords: ["appartement", "maison"] },
  { key: "office_move", name: "Transfert d'entreprise", keywords: ["bureaux", "transfert"] },
  { key: "storage", name: "Garde-meubles", keywords: ["garde-meubles", "stockage"] },
];
const maintenance = [
  { key: "contract", name: "Contrat de maintenance", keywords: ["contrat", "maintenance préventive"] },
  { key: "repair", name: "Dépannage", keywords: ["panne", "dépannage", "réparation"] },
  { key: "installation", name: "Installation", keywords: ["installation", "installer"] },
];
const landscaping = [
  { key: "garden_care", name: "Entretien d'espaces verts", keywords: ["entretien", "tonte", "espaces verts"] },
  { key: "hedge", name: "Taille de haies", keywords: ["haie", "haies"] },
  { key: "creation", name: "Création de jardin", keywords: ["création", "aménagement"], requires_visit: true },
];

export const SECTORS: Record<string, { label: string; template: SectorTemplate }> = {
  cleaning: { label: "Nettoyage professionnel", template: sector("cleaning", cleaning, ["Votre besoin", "Le lieu", "Vos coordonnées"], [
    serviceField(0, cleaning),
    field(0, "premises_type", "Type de locaux", "select", { required: true, options: opts({ office: "Bureaux", shop: "Commerce", building: "Immeuble ou copropriété", medical: "Cabinet médical", warehouse: "Entrepôt ou atelier", other: "Autre" }) }),
    field(0, "surface", "Surface", "number", { unit: "m²", help: "Une estimation suffit. Laissez vide si vous ne la connaissez pas." }),
    field(0, "floors", "Nombre d'étages", "number", { visible_if: when("premises_type", "building") }),
    field(0, "frequency", "Fréquence d'intervention", "select", { role: "frequency", required: true, options: FREQUENCIES, visible_if: when("service", "office_cleaning", "common_areas", "window_cleaning") }),
    ...place(1), ...closing(1), ...contactFields(2),
  ], ["surface"]) },
  transport: { label: "Transport", template: sector("transport", transport, ["Votre envoi", "Le trajet", "Vos coordonnées"], [
    serviceField(0, transport),
    field(0, "weight", "Poids total", "number", { unit: "kg" }),
    field(0, "pallets", "Nombre de palettes", "number", { visible_if: when("service", "pallet") }),
    field(0, "frequency", "Fréquence", "select", { role: "frequency", required: true, options: FREQUENCIES, visible_if: when("service", "regular_route") }),
    ...place(1, "Adresse d'enlèvement"), field(1, "destination", "Adresse de livraison", "text", { required: true }),
    field(1, "distance", "Distance", "number", { unit: "km" }),
    ...closing(1), ...contactFields(2),
  ], ["distance"]) },
  construction: { label: "Bâtiment", template: sector("construction", construction, ["Votre projet", "Le chantier", "Vos coordonnées"], [
    serviceField(0, construction, "Type de travaux"),
    field(0, "surface", "Surface concernée", "number", { unit: "m²" }),
    field(0, "occupied", "Le lieu est-il occupé ?", "select", { options: opts({ yes: "Oui", no: "Non" }) }),
    ...place(1, "Adresse du chantier"), ...closing(1), ...contactFields(2),
  ], ["surface"]) },
  moving: { label: "Déménagement", template: sector("moving", moving, ["Votre déménagement", "Les adresses", "Vos coordonnées"], [
    serviceField(0, moving),
    field(0, "volume", "Volume estimé", "number", { unit: "m³" }),
    field(0, "fragile", "Objets fragiles ou volumineux", "textarea"),
    ...place(1, "Adresse de départ"),
    field(1, "destination", "Adresse d'arrivée", "text", { required: true, visible_if: when("service", "home_move", "office_move") }),
    ...closing(1), ...contactFields(2),
  ], ["volume"]) },
  maintenance: { label: "Maintenance", template: sector("maintenance", maintenance, ["Votre besoin", "Le site", "Vos coordonnées"], [
    serviceField(0, maintenance),
    field(0, "equipment", "Équipement concerné", "text", { required: true }),
    field(0, "equipment_count", "Nombre d'équipements", "number"),
    field(0, "frequency", "Fréquence des passages", "select", { role: "frequency", required: true, options: FREQUENCIES, visible_if: when("service", "contract") }),
    ...place(1), ...closing(1), ...contactFields(2),
  ], ["equipment_count"]) },
  landscaping: { label: "Paysagisme", template: sector("landscaping", landscaping, ["Votre projet", "Le terrain", "Vos coordonnées"], [
    serviceField(0, landscaping),
    field(0, "surface", "Surface du terrain", "number", { unit: "m²" }),
    field(0, "hedge_length", "Longueur de haie", "number", { unit: "ml", required: true, visible_if: when("service", "hedge") }),
    field(0, "frequency", "Fréquence d'entretien", "select", { role: "frequency", required: true, options: FREQUENCIES, visible_if: when("service", "garden_care") }),
    ...place(1), ...closing(1), ...contactFields(2),
  ], ["surface"]) },
};
