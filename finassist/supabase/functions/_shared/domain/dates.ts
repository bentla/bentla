// Dates ISO « YYYY-MM-DD » manipulées en UTC pour éviter tout décalage de fuseau.
const MS_DAY = 86_400_000

export const toDate = (iso: string): Date => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export const toISO = (d: Date): string => d.toISOString().slice(0, 10)
export const addDays = (iso: string, n: number): string => toISO(new Date(toDate(iso).getTime() + n * MS_DAY))
export const diffDays = (a: string, b: string): number => Math.round((toDate(a).getTime() - toDate(b).getTime()) / MS_DAY)
export const monthKey = (iso: string): string => iso.slice(0, 7)
export const todayISO = (): string => toISO(new Date())
export const isValidISO = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = toDate(s)
  return !Number.isNaN(d.getTime()) && toISO(d) === s
}
export const startOfMonth = (iso: string): string => iso.slice(0, 8) + '01'
export const endOfMonth = (iso: string): string => {
  const d = toDate(iso)
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))
}
export const addMonths = (iso: string, n: number): string => {
  const d = toDate(iso)
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)))
}

export type PeriodKey = 'this_month' | 'last_month' | 'quarter' | 'year' | 'all'
export interface Period { key: PeriodKey; from: string | null; to: string | null; label: string }

export function resolvePeriod(key: PeriodKey, now: string): Period {
  const y = now.slice(0, 4)
  switch (key) {
    case 'this_month': return { key, from: startOfMonth(now), to: endOfMonth(now), label: 'Ce mois-ci' }
    case 'last_month': {
      const p = addMonths(startOfMonth(now), -1)
      return { key, from: p, to: endOfMonth(p), label: 'Mois dernier' }
    }
    case 'quarter': {
      const m = Number(now.slice(5, 7))
      const qStart = Math.floor((m - 1) / 3) * 3 + 1
      const from = `${y}-${String(qStart).padStart(2, '0')}-01`
      return { key, from, to: endOfMonth(addMonths(from, 2)), label: 'Ce trimestre' }
    }
    case 'year': return { key, from: `${y}-01-01`, to: `${y}-12-31`, label: `Année ${y}` }
    default: return { key: 'all', from: null, to: null, label: 'Tout' }
  }
}
export const inPeriod = (iso: string | null | undefined, p: { from: string | null; to: string | null }): boolean =>
  !!iso && (!p.from || iso >= p.from) && (!p.to || iso <= p.to)
