import type { AppData, Invoice, Transaction } from '../src/domain/types.ts'
import { emptyData } from '../src/domain/types.ts'

export const NOW = '2026-06-15'
let n = 0
export const tx = (o: Partial<Transaction> & Pick<Transaction, 'date' | 'label' | 'amountCents'>): Transaction => ({
  id: `t${++n}`, currency: 'EUR', type: o.amountCents >= 0 ? 'sale' : 'expense', source: 'bank', accountId: null, externalRef: null, feeCents: 0,
  netCents: o.amountCents, category: null, batchId: null, dedupeKey: `k${n}`, receiptNotNeeded: false, snoozedUntil: null, flags: [], ...o,
})
export const inv = (o: Partial<Invoice> & Pick<Invoice, 'partyName' | 'totalTtcCents'>): Invoice => ({
  id: `i${++n}`, direction: 'purchase', number: null, vatNumber: null, issueDate: '2026-06-01', dueDate: null, totalHtCents: null, vatCents: null, currency: 'EUR',
  vatBreakdown: [], category: 'software', documentId: null, cancelled: false, paymentReference: null, createdAt: NOW, ...o,
})
export const data = (p: Partial<AppData> = {}): AppData => ({ ...emptyData(), ...p })
