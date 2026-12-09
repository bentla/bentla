// Copie le domaine PUR (sans dépendance navigateur) vers les Edge Functions : un seul code de calcul, côté client et côté serveur.
// Usage : node scripts/sync-shared.mjs [--check]
import { cpSync, mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const src = 'src/domain'
const dst = 'supabase/functions/_shared/domain'
const SHARED = ['types', 'dates', 'money', 'text', 'categories', 'derive', 'matching', 'anomalies', 'kpis', 'tax', 'reminders', 'assistantTools', 'extraction', 'dbMapping', 'invoices']
const check = process.argv.includes('--check')
mkdirSync(dst, { recursive: true })
let drift = 0
for (const f of SHARED.map((n) => `${n}.ts`)) {
  const a = join(src, f); const b = join(dst, f)
  if (check) { if (!existsSync(b) || readFileSync(a, 'utf8') !== readFileSync(b, 'utf8')) { console.error(`Désynchronisé : ${f}`); drift++ } }
  else cpSync(a, b)
}
if (check) { if (drift) process.exit(1); console.log('Domaine partagé synchronisé.') }
else console.log(`Domaine copié vers ${dst} (${readdirSync(dst).length} fichiers).`)
