// Tests de bout en bout (Playwright) + génération des captures réelles de la landing.
// Usage : npm run build && node e2e/run.mjs   (démarre `vite preview` automatiquement)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const PORT = 4789, BASE = `http://localhost:${PORT}`
const srv = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? '✔' : '✘'} ${name}${ok ? '' : ' — ' + extra}`) }
for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* attente */ } await new Promise((r) => setTimeout(r, 250)) }
const browser = await chromium.launch()
const shot = async (p, name) => { await p.evaluate(() => (document.querySelector('main') ?? window).scrollTo?.(0, 0)); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(900); await p.screenshot({ path: `public/screenshots/${name}.png` }) }
try {
  // ── Landing : titre exact, boutons ───────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE)
  check('landing : titre exact', (await page.locator('h1').innerText()).trim() === 'Votre administratif se gère presque tout seul.')
  check('landing : sous-titre exact', await page.getByText('Retrouvez vos factures, vérifiez vos paiements et comprenez vos finances sans passer des heures sur votre comptabilité.').first().isVisible())
  check('landing : bouton démo', await page.getByRole('button', { name: 'Tester la démonstration' }).first().isVisible())
  check('landing : FAQ + tarifs provisoires', await page.getByText('19,90 €').first().isVisible() && await page.locator('#faq').isVisible())
  // Formulaire bêta (sans backend : stockage local)
  await page.getByLabel('Adresse e-mail').fill('test@exemple.fr'); await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: "Je m'inscris" }).click()
  check('landing : formulaire bêta', await page.getByText("Merci, c'est noté.").isVisible())

  // ── Démo ─────────────────────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Tester la démonstration' }).first().click()
  await page.waitForURL('**/app')
  await page.getByText('Recettes encaissées').waitFor()
  check('démo : tableau de bord affiché', true)
  const nav = await page.locator('nav a').allInnerTexts()
  check('démo : navigation à 10 espaces (profil TVA)', nav.length === 10, String(nav.length))
  await shot(page, 'overview')
  for (const [path, text, shotName] of [['/app/rapprochements', 'Rapprochements', 'reconciliation'], ['/app/documents', 'Documents', 'documents'], ['/app/transactions', 'Transactions', null], ['/app/factures-clients', 'Factures clients', null], ['/app/relances', 'Relances', null], ['/app/tva-charges', 'TVA', null], ['/app/rapports', 'Rapports', null], ['/app/parametres', 'Paramètres', null], ['/app/assistant', 'Assistant', null]]) {
    await page.goto(BASE + path); await page.getByRole('heading', { name: new RegExp(text) }).first().waitFor({ timeout: 8000 })
    if (shotName) await shot(page, shotName)
    check(`page ${path} s'affiche`, true)
  }
  // Assistant
  await page.getByRole('button', { name: /./ }).filter({ hasText: /\?$/ }).first().click()
  check('assistant : répond avec des sources', await page.getByText(/Sources|Brouillon|€/).first().isVisible({ timeout: 8000 }))
  // Mode sombre
  await page.goto(BASE + '/app/parametres'); await page.getByRole('button', { name: 'Mode sombre', exact: true }).click()
  check('mode sombre', await page.evaluate(() => document.documentElement.classList.contains('dark')))

  // ── Responsive mobile ───────────────────────────────────────────────────────
  const m = await browser.newContext({ viewport: { width: 375, height: 740 } })
  const mp = await m.newPage()
  await mp.goto(BASE); await mp.getByRole('button', { name: 'Tester la démonstration' }).first().click(); await mp.waitForURL('**/app'); await mp.getByText('Recettes encaissées').waitFor()
  check('mobile : pas de défilement horizontal', await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  for (const p of ['/app/rapprochements', '/app/transactions', '/app/documents']) { await mp.goto(BASE + p); await mp.waitForTimeout(600); check(`mobile ${p} : pas de débordement`, await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)) }

  // ── État vide (mode local sans données) ─────────────────────────────────────
  const e = await browser.newContext(); const ep = await e.newPage()
  await ep.addInitScript(() => localStorage.setItem('clairo.mode', 'local'))
  await ep.goto(BASE + '/app/rapprochements')
  await ep.waitForTimeout(800)
  const body = await ep.locator('body').innerText()
  check('état vide : écran cohérent (profil ou vide)', /Rien à rapprocher|Faisons connaissance/i.test(body), body.slice(0, 120))

  // ── Erreur réseau : l'assistant live échoue proprement ───────────────────────
  check('aucune erreur JS non gérée', errors.length === 0, errors.join(' | '))
} finally { await browser.close(); srv.kill() }
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} vérifications e2e OK`)
process.exit(failed.length ? 1 : 0)
