import type { CompanyProfile, Invoice, Reminder, ReminderLevel } from './types.ts'
import { formatMoney } from './money.ts'
import { diffDays } from './dates.ts'
import { uid } from './text.ts'

export const LEVEL_LABEL: Record<ReminderLevel, string> = {
  before: 'Rappel avant échéance', first: 'Première relance courtoise', second: 'Deuxième relance', firm: 'Relance ferme',
}

export function suggestLevel(daysLate: number, history: Reminder[]): ReminderLevel {
  if (daysLate <= 0) return 'before'
  const sent = history.filter((r) => r.markedSentAt).length
  if (sent === 0 && daysLate < 15) return 'first'
  if (sent <= 1 && daysLate < 30) return daysLate < 15 ? 'first' : 'second'
  if (sent === 0) return 'first'
  return sent >= 2 || daysLate >= 30 ? 'firm' : 'second'
}

const fmtDate = (iso: string | null) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'la date prévue')

export function draftReminder(inv: Invoice, level: ReminderLevel, company: CompanyProfile | null, outstandingCents: number, now: string): Pick<Reminder, 'subject' | 'body' | 'level'> {
  const amount = formatMoney(outstandingCents, inv.currency)
  const num = inv.number ? `n° ${inv.number}` : 'en référence'
  const late = inv.dueDate ? Math.max(0, diffDays(now, inv.dueDate)) : 0
  const from = company ? `${company.firstName} ${company.lastName}`.trim() : ''
  const sig = `Cordialement,\n${from}${company?.companyName ? `\n${company.companyName}` : ''}`
  const due = fmtDate(inv.dueDate)
  const hello = `Bonjour,`
  switch (level) {
    case 'before':
      return { level, subject: `Rappel : facture ${num} à échéance le ${due}`, body: `${hello}\n\nPetit rappel : la facture ${num} d'un montant de ${amount} arrive à échéance le ${due}.\n\nSi le règlement est déjà programmé, merci de ne pas tenir compte de ce message.\n\n${sig}` }
    case 'first':
      return { level, subject: `Facture ${num} — règlement en attente`, body: `${hello}\n\nSauf erreur de ma part, je n'ai pas encore reçu le règlement de la facture ${num} (${amount}), échue le ${due}${late ? `, soit ${late} jours` : ''}.\n\nIl s'agit peut-être d'un simple oubli. Pouvez-vous me confirmer la date de paiement prévue ?\n\n${sig}` }
    case 'second':
      return { level, subject: `2e relance — facture ${num} (${amount})`, body: `${hello}\n\nJe reviens vers vous au sujet de la facture ${num} de ${amount}, échue le ${due}${late ? ` (${late} jours de retard)` : ''}, restée sans règlement malgré mon précédent message.\n\nMerci de procéder au paiement dans les meilleurs délais, ou de m'indiquer si un point bloque le règlement.\n\n${sig}` }
    default:
      return { level, subject: `Dernière relance avant mise en demeure — facture ${num}`, body: `${hello}\n\nMalgré mes relances, la facture ${num} de ${amount}, échue le ${due}${late ? ` (${late} jours de retard)` : ''}, reste impayée.\n\nSans règlement sous 8 jours, je serai contraint d'engager les démarches de recouvrement, y compris l'application des pénalités de retard et de l'indemnité forfaitaire de recouvrement prévues par la loi.\n\n${sig}` }
  }
}

export const newReminder = (invoiceId: string, d: Pick<Reminder, 'subject' | 'body' | 'level'>, now: string): Reminder => ({
  id: uid('rm'), invoiceId, level: d.level, subject: d.subject, body: d.body, createdAt: now, markedSentAt: null,
})
