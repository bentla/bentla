export const toCents = (v: number): number => Math.round(v * 100 + (v < 0 ? -1e-9 : 1e-9))
export const centsToNumber = (c: number): number => c / 100

export function formatMoney(cents: number | null | undefined, currency = 'EUR', opts: { sign?: boolean } = {}): string {
  if (cents === null || cents === undefined) return '—'
  const s = new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100)
  return opts.sign && cents > 0 ? `+${s}` : s
}

/** Calcule la TVA incluse dans un TTC pour un taux donné (en %), arrondi au centime. */
export const vatFromTtc = (ttc: number, ratePct: number): number => Math.round(ttc - ttc / (1 + ratePct / 100))
export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)

/** Convertit un texte monétaire (« 1 234,56 € », « 1.234,56 », « (12.50) », « -12,5 ») en centimes. */
export function parseAmount(raw: unknown, decimal: ',' | '.' | 'auto' = 'auto'): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? toCents(raw) : null
  let s = String(raw).trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, '') }
  s = s.replace(/[\s  ]/g, '').replace(/[€$£]|EUR|USD|GBP|CHF/gi, '')
  if (s.startsWith('-') || s.startsWith('−')) { neg = !neg; s = s.slice(1) }
  else if (s.startsWith('+')) s = s.slice(1)
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null
  let dec = decimal
  if (dec === 'auto') {
    const lastC = s.lastIndexOf(','); const lastD = s.lastIndexOf('.')
    if (lastC >= 0 && lastD >= 0) dec = lastC > lastD ? ',' : '.'
    else if (lastC >= 0) dec = (s.match(/,/g)!.length === 1 && s.length - lastC - 1 !== 3) ? ',' : '.'
    else if (lastD >= 0) dec = (s.match(/\./g)!.length === 1 && s.length - lastD - 1 !== 3) ? '.' : ','
    else dec = '.'
    if (lastC >= 0 && lastD < 0 && dec === '.') s = s.replace(/,/g, '')
    else if (lastD >= 0 && lastC < 0 && dec === ',') s = s.replace(/\./g, '')
  }
  const thousands = dec === ',' ? '.' : ','
  s = s.split(thousands).join('')
  if (dec === ',') s = s.replace(',', '.')
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return toCents(neg ? -n : n)
}

/** Détecte le séparateur décimal dominant d'un échantillon de valeurs. */
export function detectDecimal(values: string[]): ',' | '.' {
  let comma = 0; let dot = 0
  for (const v of values) {
    const s = String(v ?? '').trim()
    if (/,\d{1,2}\D*$/.test(s)) comma++
    else if (/\.\d{1,2}\D*$/.test(s)) dot++
  }
  return comma > dot ? ',' : '.'
}
