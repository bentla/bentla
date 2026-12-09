import { useEffect, useState } from 'react'
import { parseAmount } from '../domain/money.ts'
import { Input } from './ui.tsx'

/** Saisie d'un montant en euros (« 1 234,56 »), converti en centimes entiers à la sortie du champ. */
export function AmountInput({ cents, onChange, id, invalid, 'aria-label': aria }: { cents: number | null; onChange: (c: number | null) => void; id?: string; invalid?: boolean; 'aria-label'?: string }) {
  const fmt = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','))
  const [text, setText] = useState(fmt(cents))
  useEffect(() => { setText(fmt(cents)) }, [cents])
  const bad = text.trim() !== '' && parseAmount(text) === null
  return (
    <Input id={id} aria-label={aria} inputMode="decimal" value={text} aria-invalid={bad || invalid} className={bad || invalid ? 'border-warning ring-1 ring-warning/40' : ''}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (text.trim() === '') onChange(null); else { const v = parseAmount(text); if (v !== null) { onChange(v); setText(fmt(v)) } } }} />
  )
}
