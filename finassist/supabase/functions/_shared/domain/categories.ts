export interface Category {
  id: string
  label: string
  /** TVA récupérable ? `verify` = règle particulière : jamais comptée automatiquement. */
  vatDeductible: 'yes' | 'verify' | 'no'
  /** Une facture est-elle normalement attendue pour une dépense de cette catégorie ? */
  needsReceipt: boolean
  keywords: RegExp | null
}

export const CATEGORIES: Category[] = [
  { id: 'software', label: 'Logiciels & abonnements', vatDeductible: 'yes', needsReceipt: true, keywords: /adobe|notion|github|figma|canva|openai|slack|zoom|dropbox|google (workspace|one|cloud)|microsoft|office ?365|atlassian|jetbrains|1password|mailchimp|qonto ?plus|linear|vercel|netlify|supabase/i },
  { id: 'hosting', label: 'Hébergement & domaines', vatDeductible: 'yes', needsReceipt: true, keywords: /\bovh|scaleway|aws|amazon web|digitalocean|gandi|namecheap|cloudflare|hetzner|heroku/i },
  { id: 'telecom', label: 'Téléphone & internet', vatDeductible: 'yes', needsReceipt: true, keywords: /orange|sfr|bouygues|free mobile|free sas|ovh telecom/i },
  { id: 'rent', label: 'Loyer & coworking', vatDeductible: 'yes', needsReceipt: true, keywords: /coworking|loyer|wework|hub|regus/i },
  { id: 'travel', label: 'Déplacements', vatDeductible: 'verify', needsReceipt: true, keywords: /sncf|ouigo|uber|bolt|taxi|air france|easyjet|ryanair|total ?energies|esso|parking|navigo|ratp|blablacar|booking|airbnb/i },
  { id: 'meals', label: 'Repas & restauration', vatDeductible: 'verify', needsReceipt: true, keywords: /restaurant|brasserie|cafe|café|deliveroo|uber ?eats|boulangerie|mcdo|mcdonald|pizza|sushi|bistro/i },
  { id: 'ads', label: 'Publicité & marketing', vatDeductible: 'yes', needsReceipt: true, keywords: /meta ads|facebook ads|google ads|linkedin ads|tiktok ads|mailjet|sendinblue|brevo|vistaprint/i },
  { id: 'office', label: 'Matériel & fournitures', vatDeductible: 'yes', needsReceipt: true, keywords: /amazon|amzn|fnac|darty|boulanger|ikea|leroy|castorama|bureau vallee|apple store|micromania|ldlc|rue du commerce/i },
  { id: 'subcontracting', label: 'Sous-traitance & freelances', vatDeductible: 'yes', needsReceipt: true, keywords: /freelance|prestation|malt|upwork/i },
  { id: 'insurance', label: 'Assurances', vatDeductible: 'no', needsReceipt: true, keywords: /assurance|axa|maif|macif|hiscox|allianz|april/i },
  { id: 'gifts', label: 'Cadeaux & réceptions', vatDeductible: 'verify', needsReceipt: true, keywords: /cadeau|fleur|champagne|cave|chocolat/i },
  { id: 'bank_fees', label: 'Frais bancaires', vatDeductible: 'no', needsReceipt: false, keywords: /frais|commission|cotisation carte|agios|tenue de compte|abonnement (banque|compte)/i },
  { id: 'payment_fees', label: 'Frais de paiement (Stripe, PayPal)', vatDeductible: 'no', needsReceipt: false, keywords: null },
  { id: 'taxes_social', label: 'Impôts & cotisations sociales', vatDeductible: 'no', needsReceipt: false, keywords: /urssaf|dgfip|impots?|impôts?|tresor public|trésor public|sie |cipav|ssi |cfe|tva\b|carsat|retraite/i },
  { id: 'uncategorized', label: 'À catégoriser', vatDeductible: 'verify', needsReceipt: true, keywords: null },
]
const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]))
export const getCategory = (id: string | null | undefined): Category => BY_ID.get(id ?? '') ?? BY_ID.get('uncategorized')!
export const categoryLabel = (id: string | null | undefined): string => getCategory(id).label

export function categorize(label: string): string {
  for (const c of CATEGORIES) if (c.keywords && c.keywords.test(label)) return c.id
  return 'uncategorized'
}
