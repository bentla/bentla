// Normalisation et comparaison approximative des libellés / noms de fournisseurs.

const LEGAL = new Set(['sarl', 'sas', 'sasu', 'eurl', 'sa', 'sci', 'inc', 'ltd', 'llc', 'gmbh', 'bv', 'ab', 'plc', 'corp', 'co', 'cie', 'et', 'and'])
const NOISE = new Set([
  'eu', 'europe', 'france', 'fr', 'com', 'www', 'payment', 'paiement', 'cb', 'carte', 'card', 'prlv', 'prelevement', 'vir', 'virement',
  'sepa', 'facture', 'fact', 'fa', 'ref', 'no', 'num', 'inv', 'invoice', 'pmt', 'order', 'commande', 'achat', 'paypal', 'sumup',
  'marketplace', 'services', 'service', 'store', 'online', 'the', 'le', 'la', 'les', 'de', 'du', 'des', 'chez', 'sur', 'pour',
])
const ALIASES: Record<string, string> = {
  amzn: 'amazon', amz: 'amazon', mktplace: 'amazon', mktp: 'amazon', ggl: 'google', goog: 'google', msft: 'microsoft', fb: 'facebook',
  meta: 'facebook', ovhcloud: 'ovh', adobesystems: 'adobe', sncfconnect: 'sncf', oui: 'sncf',
}

export const stripAccents = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export function tokens(raw: string): string[] {
  const s = stripAccents(raw.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim()
  const out: string[] = []
  for (const t of s.split(' ')) {
    if (!t || t.length < 2 || /^\d+$/.test(t) || LEGAL.has(t) || NOISE.has(t)) continue
    const a = ALIASES[t] ?? t
    if (NOISE.has(a)) continue
    out.push(a)
  }
  return out
}

/** Nom normalisé servant de clé de regroupement (« AMAZON EU SARL » → « amazon »). */
export const normalizeName = (raw: string): string => tokens(raw).join(' ')

function trigrams(s: string): Set<string> {
  const p = `  ${s} `
  const set = new Set<string>()
  for (let i = 0; i < p.length - 2; i++) set.add(p.slice(i, i + 3))
  return set
}
function dice(a: string, b: string): number {
  if (!a || !b) return 0
  const A = trigrams(a); const B = trigrams(b)
  let inter = 0
  for (const t of A) if (B.has(t)) inter++
  return (2 * inter) / (A.size + B.size)
}

/** Similarité 0..1 entre deux noms. Ne suffit jamais, seule, à valider un rapprochement. */
export function nameSimilarity(a: string, b: string): number {
  const ta = tokens(a); const tb = tokens(b)
  if (!ta.length || !tb.length) return 0
  const sa = new Set(ta); const sb = new Set(tb)
  let inter = 0
  for (const t of sa) if (sb.has(t)) inter++
  const containment = inter / Math.min(sa.size, sb.size)
  const prefix = ta.some((x) => tb.some((y) => x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x)))) ? 0.8 : 0
  return Math.min(1, Math.max(containment * 0.95, dice(ta.join(' '), tb.join(' ')), prefix))
}

/** Forme compacte alphanumérique pour chercher un numéro de facture dans un libellé. */
export const compact = (s: string): string => stripAccents(s.toLowerCase()).replace(/[^a-z0-9]/g, '')

export function containsReference(haystack: string, ref: string | null | undefined): boolean {
  if (!ref) return false
  const r = compact(ref)
  if (r.length < 4 || !/\d/.test(r)) return false
  return compact(haystack).includes(r)
}

export const hashString = (s: string): string => {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}
export const uid = (_prefix = 'id'): string =>
  globalThis.crypto?.randomUUID?.() ?? `${'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16))}`

/** Libellé lisible d'une opération (« PRLV NOTION LABS 2026-01 » → « Notion Labs »). */
export function cleanLabel(label: string): string {
  const t = label
    .replace(/^(?:\s*(?:cb|prlv|prelevement|prélèvement|vir|virement|sepa|carte|paiement|pmt)\b\.?\s*)+/i, '')
    .replace(/[*]+/g, ' ')
    .replace(/\b[A-Z]{1,4}-?\d{4}-?\d{2,}\b|\b\d{5,}\b/g, '')
    .replace(/\s+/g, ' ').trim()
  const base = t || label
  return base.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
}

/** UUID v4-compatible déterministe (mêmes entrées → même identifiant) : évite de recréer les propositions à chaque recalcul. */
export function stableUuid(s: string): string {
  const a = hashString(s).padStart(12, '0'); const b = hashString(s + '#2').padStart(12, '0'); const c = hashString(s + '#3').padStart(12, '0')
  const h = (a + b + c).replace(/[^0-9a-f]/g, (ch) => ((ch.charCodeAt(0) * 7) % 16).toString(16)).padEnd(32, '0')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}
