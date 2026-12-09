import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, FileUp, GitMerge, Lock, ShieldCheck, Sparkles } from 'lucide-react'
import { Button, Card, Field, Input, Notice, Select } from '../components/ui.tsx'
import { Logo } from '../components/Logo.tsx'
import { Money } from '../components/format.tsx'
import { runMatching } from '../domain/matching.ts'
import { DEFAULT_MATCH_CONFIG, type Invoice, type Transaction } from '../domain/types.ts'
import { supabase } from '../lib/supabase.ts'
import { useApp } from '../store/store.tsx'

const tx = (id: string, date: string, label: string, amountCents: number): Transaction => ({ id, date, label, amountCents, currency: 'EUR', type: amountCents < 0 ? 'expense' : 'sale', source: 'bank', accountId: null, externalRef: null, feeCents: 0, netCents: amountCents, category: null, batchId: null, dedupeKey: id, receiptNotNeeded: false, snoozedUntil: null, flags: [] })
const inv = (id: string, direction: 'sale' | 'purchase', partyName: string, number: string, issueDate: string, ttc: number): Invoice => ({ id, direction, number, partyName, vatNumber: null, issueDate, dueDate: null, totalHtCents: null, vatCents: null, totalTtcCents: ttc, currency: 'EUR', vatBreakdown: [], category: null, documentId: null, cancelled: false, paymentReference: number, createdAt: issueDate })
// Données entièrement fictives.
const DEMO_TX = [tx('t1', '2025-03-04', 'VIR ATELIER LUMEN FACT-2025-014', 120000), tx('t2', '2025-03-06', 'CB OUTILCLOUD ABONNEMENT', -2400), tx('t3', '2025-03-09', 'VIR STUDIO NORD', 80000), tx('t4', '2025-03-10', 'CB PAPETERIE DU PORT', -4590)]
const DEMO_INV = [inv('i1', 'sale', 'Atelier Lumen', 'FACT-2025-014', '2025-02-20', 120000), inv('i2', 'sale', 'Studio Nord', 'FACT-2025-015', '2025-02-25', 80000), inv('i3', 'sale', 'Studio Nord', 'FACT-2025-016', '2025-02-26', 80000), inv('i4', 'purchase', 'OutilCloud', 'OC-8841', '2025-03-06', 2400)]

function LiveMatching() {
  const run = useMemo(() => runMatching(DEMO_TX, DEMO_INV, [], DEFAULT_MATCH_CONFIG, '2025-03-12T00:00:00Z'), [])
  const [step, setStep] = useState(0)
  const byTx = (id: string) => run.matches.filter((m) => m.transactionId === id && m.status !== 'rejected')
  const label = (id: string) => DEMO_INV.find((i) => i.id === id)!
  return (
    <Card className="p-5">
      <div className="mb-3 flex gap-2 text-sm">{['Paiements', 'Rapprochement', 'Résultat'].map((s, i) => <button key={s} onClick={() => setStep(i)} className={`rounded-full px-3 py-1 ${step === i ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-muted'}`}>{s}</button>)}</div>
      <ul className="space-y-2 text-sm">
        {DEMO_TX.map((t) => {
          const ms = byTx(t.id); const m = ms[0]
          return (
            <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2">
              <span className="min-w-0 flex-1 truncate">{t.label}</span><Money cents={t.amountCents} sign />
              {step >= 1 && (m ? <span className={`rounded-full px-2 py-0.5 text-xs ${m.status === 'confirmed' ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'}`}>{m.status === 'confirmed' ? `Confirmé · ${label(m.allocations[0].invoiceId).number}` : m.status === 'ambiguous' ? 'Plusieurs factures possibles — à vous de choisir' : 'Proposé — à valider'}</span> : <span className="rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">Justificatif manquant</span>)}
            </li>
          )
        })}
      </ul>
      {step === 2 && <p className="mt-3 text-sm text-muted">Le montant exact avec la référence de facture est confirmé automatiquement. Deux factures identiques ? Je ne devine pas : je vous demande. Données fictives, calcul réel du moteur.</p>}
      {step < 2 && <Button size="sm" variant="ghost" className="mt-3" onClick={() => setStep(step + 1)}>Étape suivante<ArrowRight className="h-3.5 w-3.5" /></Button>}
    </Card>
  )
}

const FAQ: [string, string][] = [
  ['Mes données financières sont-elles protégées ?', 'Les données sont isolées par espace de travail (règles d\'accès au niveau de la base), les justificatifs sont stockés dans un espace privé et la clé de l\'IA reste côté serveur. Aucun audit de sécurité externe n\'a encore été réalisé.'],
  ['L\'IA peut-elle se tromper ?', 'Oui. Elle propose, vous validez : les champs incertains sont laissés vides, les montants sont recontrôlés par le code, et rien d\'incertain n\'est validé à votre place.'],
  ['Envoyez-vous des e-mails à mes clients ?', 'Non. Les relances sont des brouillons que vous copiez et envoyez vous-même.'],
  ['Est-ce que cela remplace mon comptable ?', 'Non. L\'outil prépare vos pièces et vos chiffres ; les estimations de TVA et de cotisations sont indicatives. Le dossier exporté n\'est pas un fichier FEC.'],
  ['Puis-je essayer sans compte ?', 'Oui : la démonstration utilise des données fictives (50 transactions, 35 documents) et ne demande aucune donnée réelle.'],
  ['Combien ça coûte ?', 'Tarifs prévisionnels : 19,90 € et 29,90 € par mois. La facturation n\'est pas encore activée : la bêta est gratuite.'],
]

export default function Landing() {
  const { store } = useApp()
  const nav = useNavigate()
  const [open, setOpen] = useState<number | null>(0)
  const startDemo = () => { store.startDemo(); nav('/app') }
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4"><Logo />
          <nav className="flex items-center gap-2 text-sm"><a href="#faq" className="hidden px-2 text-muted hover:text-fg sm:block">FAQ</a><a href="#beta" className="hidden px-2 text-muted hover:text-fg sm:block">Bêta</a><Link to="/connexion" className="px-2 text-muted hover:text-fg">Connexion</Link><Button size="sm" onClick={startDemo}>Tester la démonstration</Button></nav>
        </div>
      </header>
      <main>
        <section className="mx-auto max-w-4xl px-4 pb-14 pt-16 text-center">
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Votre administratif se gère presque tout seul.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted">Retrouvez vos factures, vérifiez vos paiements et comprenez vos finances sans passer des heures sur votre comptabilité.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3"><Button size="lg" onClick={startDemo}>Tester la démonstration<ArrowRight className="h-4 w-4" /></Button><a href="#beta"><Button size="lg" variant="secondary">Rejoindre la bêta</Button></a></div>
          <p className="mt-3 text-xs text-muted">Démonstration avec données fictives — aucune inscription.</p>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-14">
          <img src={import.meta.env.BASE_URL + 'screenshots/overview.png'} alt="Tableau de bord de l'application (données fictives)" loading="lazy" className="w-full rounded-xl border border-border shadow-lg" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
          <p className="mt-2 text-center text-xs text-muted">Capture réelle de l'application, mode démonstration (données fictives).</p>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Un assistant qui vérifie, pas qui devine</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[[FileUp, 'Retrouve vos factures', 'Importez PDF ou photos : l\'IA lit la facture, les champs douteux sont signalés, vous corrigez à côté du document.'], [GitMerge, 'Vérifie vos paiements', 'Un moteur déterministe rapproche factures et paiements. Un doute ? Il vous le demande.'], [Sparkles, 'Dit ce qu\'il reste à faire', 'Justificatifs manquants, factures impayées, anomalies expliquées simplement.']].map(([Icon, t, d]) => { const I = Icon as typeof FileUp; return <Card key={t as string} className="p-5"><I className="h-6 w-6 text-primary" /><h3 className="mt-3 font-medium">{t as string}</h3><p className="mt-1 text-sm text-muted">{d as string}</p></Card> })}
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Essayez le rapprochement (données fictives)</h2>
          <p className="mx-auto mb-6 mt-2 max-w-xl text-center text-sm text-muted">Ceci utilise le vrai moteur de l'application sur quatre paiements d'exemple.</p>
          <LiveMatching />
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">En 3 étapes</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {['Importez vos factures et votre relevé (CSV/Excel, Stripe, PayPal).', 'Validez les quelques cas incertains que l\'assistant vous présente.', 'Consultez votre tableau de bord et exportez le dossier pour votre comptable.'].map((s, i) => <li key={s}><Card className="h-full p-5"><span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-fg">{i + 1}</span><p className="mt-3 text-sm">{s}</p></Card></li>)}
          </ol>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <figure><img src={import.meta.env.BASE_URL + 'screenshots/reconciliation.png'} alt="Écran de rapprochement (données fictives)" loading="lazy" className="w-full rounded-xl border border-border" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /></figure>
            <figure><img src={import.meta.env.BASE_URL + 'screenshots/documents.png'} alt="Écran des documents (données fictives)" loading="lazy" className="w-full rounded-xl border border-border" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /></figure>
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-14">
          <h2 className="flex items-center justify-center gap-2 text-center text-2xl font-semibold tracking-tight"><ShieldCheck className="h-6 w-6 text-primary" />Sécurité et confiance</h2>
          <ul className="mx-auto mt-6 max-w-2xl space-y-2 text-sm">
            {['Isolation stricte des données par espace de travail (RLS Postgres, testée).', 'Justificatifs dans un espace privé, accessibles par lien temporaire.', 'Clé de l\'IA uniquement côté serveur, jamais dans le navigateur.', 'Aucun envoi automatique d\'e-mail ou de relance.', 'Export et suppression de vos données à tout moment.'].map((s) => <li key={s} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />{s}</li>)}
          </ul>
          <Notice tone="warning"><span className="text-sm">Produit en bêta : aucun audit de sécurité ou de conformité externe n'a encore été réalisé. Les estimations fiscales sont indicatives. Ne téléversez pas de données sensibles dans la démonstration.</span></Notice>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Tarifs prévisionnels</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {[['Essentiel', '19,90 €', 'Pour démarrer seul'], ['Pro', '29,90 €', 'Pour aller plus loin']].map(([n, p, d]) => <Card key={n} className="p-5 text-center"><p className="font-medium">{n}</p><p className="mt-2 text-3xl font-semibold">{p}<span className="text-sm font-normal text-muted"> /mois</span></p><p className="mt-1 text-sm text-muted">{d}</p><p className="mt-3 text-xs text-muted">Facturation non activée — bêta gratuite.</p></Card>)}
          </div>
          <p className="mt-3 text-center text-xs text-muted">Tarifs provisoires, susceptibles de changer. Paiement en ligne et envoi d'e-mails : à venir.</p>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-4 py-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Questions fréquentes</h2>
          <div className="mt-6 divide-y divide-border rounded-xl border border-border">
            {FAQ.map(([q, a], i) => <div key={q}><button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{q}<span aria-hidden>{open === i ? '−' : '+'}</span></button>{open === i && <p className="px-4 pb-4 text-sm text-muted">{a}</p>}</div>)}
          </div>
        </section>

        <section id="beta" className="mx-auto max-w-xl px-4 py-14"><BetaForm /></section>
      </main>
      <footer className="border-t border-border py-8 text-center text-xs text-muted"><Lock className="mx-auto mb-2 h-4 w-4" />© Clairo — bêta. Ce service ne constitue pas un conseil comptable, fiscal ou juridique.</footer>
    </div>
  )
}

function BetaForm() {
  const [email, setEmail] = useState(''); const [profile, setProfile] = useState(''); const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [consent, setConsent] = useState(false)
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && consent
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!valid) return
    setBusy(true); setErr(null)
    try {
      if (supabase) {
        const { error } = await supabase.from('beta_signups').insert({ email: email.trim(), profile: profile || null, consent: true })
        if (error && error.code !== '23505') throw error
      } else {
        const list = JSON.parse(localStorage.getItem('clairo.beta') ?? '[]') as string[]
        localStorage.setItem('clairo.beta', JSON.stringify([...list, email.trim()]))
      }
      setOk(true)
    } catch { setErr('Inscription impossible pour le moment. Réessayez dans un instant.') } finally { setBusy(false) }
  }
  if (ok) return <Card className="p-6 text-center"><Check className="mx-auto h-8 w-8 text-success" /><p className="mt-2 font-medium">Merci, c'est noté.</p><p className="mt-1 text-sm text-muted">{supabase ? 'Nous vous écrirons quand la bêta ouvrira.' : 'Sans serveur configuré, votre demande n\'est enregistrée que dans ce navigateur.'}</p></Card>
  return (
    <Card className="p-6">
      <h2 className="text-xl font-semibold tracking-tight">Rejoindre la bêta</h2>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <Field label="Adresse e-mail"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Field label="Vous êtes (facultatif)"><Select value={profile} onChange={(e) => setProfile(e.target.value)}><option value="">—</option><option>Freelance</option><option>Micro-entrepreneur</option><option>Petite entreprise</option><option>Comptable</option></Select></Field>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />J'accepte d'être contacté(e) à propos de la bêta. Mon adresse ne sert qu'à cela et je peux demander sa suppression.</label>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" loading={busy} disabled={!valid} className="w-full">Je m'inscris</Button>
      </form>
    </Card>
  )
}
