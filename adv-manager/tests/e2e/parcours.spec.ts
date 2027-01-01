import { createServer } from "node:http";
import { devices, expect, test, type Page } from "@playwright/test";

const ORG = "/app/netpro77-demo";
const errors: string[] = [];
test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });

async function login(page: Page) {
  await page.goto("/connexion");
  await page.getByRole("button", { name: /démonstration/i }).click();
  await page.waitForURL(`**${ORG}`);
}
async function formUrl(page: Page) {
  await page.goto(`${ORG}/formulaires`);
  return (await page.getByRole("link", { name: "Voir", exact: true }).first().getAttribute("href"))!;
}
type Target = Pick<Page, "getByLabel" | "getByRole" | "getByText">;
async function fillForm(p: Target, company: string, email: string) {
  await p.getByLabel(/Type de prestation/).selectOption({ label: "Nettoyage de bureaux" });
  await p.getByLabel(/Type de locaux/).selectOption({ label: "Bureaux" });
  await expect(p.getByLabel(/Nombre d'étages/)).toHaveCount(0);
  await p.getByLabel(/^Surface/).fill("200");
  await p.getByLabel(/Fréquence/).selectOption({ label: "1 fois par semaine" });
  await p.getByRole("button", { name: "Continuer" }).click();
  await p.getByLabel(/Adresse d'intervention/).fill("1 rue du Test");
  await p.getByLabel(/Code postal/).fill("77000");
  await p.getByRole("button", { name: "Continuer" }).click();
  await p.getByLabel(/Nom de l'entreprise/).fill(company);
  await p.getByLabel(/Votre nom/).fill("Zoé Exemple");
  await p.getByLabel(/Email/).fill(email);
  await p.getByRole("button", { name: "Envoyer ma demande" }).click();
  await expect(p.getByText(/Référence : DEM-/)).toBeVisible();
  return (await p.getByText(/Référence : DEM-/).textContent())!.split(": ")[1];
}

test("du formulaire public à l'acceptation du devis", async ({ page, browser }) => {
  await login(page);
  const company = `Société Fictive ${Date.now()}`, url = await formUrl(page);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await visitor.getByRole("button", { name: "Continuer" }).click();
  await expect(visitor.getByText("Ce champ est obligatoire.").first()).toBeVisible();
  await visitor.waitForTimeout(2100); // délai minimal anti-robot
  const ref = await fillForm(visitor, company, `zoe-${Date.now()}@exemple.invalid`);

  await page.goto(`${ORG}/demandes?q=${ref}`);
  await page.getByRole("link", { name: company }).click();
  await expect(page.getByText("Demande qualifiée").first()).toBeVisible();
  await page.getByRole("button", { name: "Préparer le devis" }).click();
  await page.waitForURL(/\/devis\/[0-9a-f-]+$/);
  // 200 m² ÷ 200 m²/h = 1 h à 30 €, relevé au minimum de 45 € + 5 € de déplacement, 4,33 passages.
  await expect(page.getByText(/216,50\s€/).first()).toBeVisible();
  for (const width of [1440, 1280, 1024, 390]) { // les lignes restent dans leur carte
    await page.setViewportSize({ width, height: 800 });
    const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll("form fieldset, form fieldset *")].map((e) => e.getBoundingClientRect().right - e.closest("form")!.getBoundingClientRect().right)));
    expect(over, `${width} px`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: /Valider/ }).click();
  await page.getByRole("button", { name: "Simuler l'envoi" }).click();
  await expect(page.getByText(/Envoi simulé/)).toBeVisible();
  const pdf = await page.request.get(page.url().replace(`${ORG}/devis/`, "/api/quotes/") + "/pdf");
  expect([pdf.status(), pdf.headers()["content-type"]]).toEqual([200, "application/pdf"]);

  await page.goto(`${ORG}/communications?q=${ref}`);
  const body = await page.locator("main").textContent();
  const link = body?.match(/http:\/\/localhost:3000\/devis\/[\w.-]+/)?.[0];
  expect(link).toBeTruthy();
  await visitor.goto(link!);
  await visitor.getByLabel("Votre nom et prénom").fill("Zoé Exemple");
  await visitor.getByLabel(/je l'accepte/).check();
  await visitor.getByRole("button", { name: "Accepter le devis" }).click();
  await expect(visitor.getByText(/Devis accepté le/)).toBeVisible();
  await page.goto(`${ORG}/demandes?q=${ref}&vue=tableau`);
  await expect(page.getByRole("row", { name: new RegExp(ref) })).toContainText("Accepté");
});

test("formulaire intégré sur un site autorisé, refusé ailleurs", async ({ page, browser }) => {
  await login(page);
  const key = (await formUrl(page)).split("/f/")[1];
  const html = `<!doctype html><title>Site externe</title><h1>Mon site</h1><script src="http://localhost:3000/embed.js" data-form="${key}" async></script>`;
  const serve = (port: number) => new Promise<ReturnType<typeof createServer>>((ok) => { const s = createServer((_, r) => r.setHeader("content-type", "text/html; charset=utf-8").end(html)); s.listen(port, () => ok(s)); });
  const [allowed, denied] = await Promise.all([serve(4101), serve(4102)]);
  try {
    await page.goto(`${ORG}/formulaires`);
    await page.getByRole("link", { name: "Formulaire principal", exact: true }).click();
    await page.getByLabel(/Sites autorisés/).fill("http://localhost:4101/contact");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Formulaire enregistré.")).toBeVisible();
    const site = await (await browser.newContext()).newPage();
    await site.goto("http://localhost:4101");
    const frame = site.frameLocator("iframe");
    await expect(frame.getByRole("heading", { name: "Demande de devis" })).toBeVisible();
    await site.waitForTimeout(2100);
    await fillForm(frame as unknown as Target, `Intégrée ${Date.now()}`, `site-${Date.now()}@exemple.invalid`);
    await site.goto("http://localhost:4102");
    await site.waitForTimeout(1500);
    await expect(site.frameLocator("iframe").getByRole("heading", { name: "Demande de devis" })).toHaveCount(0);
  } finally { allowed.close(); denied.close(); }
});

test("créer une question conditionnelle sans code", async ({ page }) => {
  await login(page);
  await page.goto(`${ORG}/formulaires`);
  const url = await formUrl(page);
  await page.getByRole("link", { name: "Formulaire principal", exact: true }).click();
  const label = `Question ${Date.now()}`;
  await page.getByRole("button", { name: "Ajouter une question" }).first().click();
  await page.getByLabel("Intitulé").fill(label);
  await page.getByLabel("Type de réponse").click();
  await page.getByRole("button", { name: "Ajouter une condition" }).click();
  await page.getByLabel("Question", { exact: true }).selectOption({ label: "Type de locaux" });
  await page.getByLabel("Commerce", { exact: true }).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Formulaire enregistré.")).toBeVisible();
  await page.goto(url);
  await page.getByLabel(/Type de locaux/).selectOption({ label: "Bureaux" });
  await expect(page.getByLabel(label)).toHaveCount(0);
  await page.getByLabel(/Type de locaux/).selectOption({ label: "Commerce" });
  await expect(page.getByLabel(label)).toBeVisible();
});

test("email simulé, relance avancée, tarif testé", async ({ page }) => {
  await login(page);
  await page.goto(`${ORG}/communications`);
  await page.getByRole("button", { name: "Simuler la réception" }).click();
  await expect(page.getByText(/Une demande a été créée|Message (rattaché|à valider)/)).toBeVisible();
  await page.goto(`${ORG}/automatisations`);
  await expect(page.getByText(/Envois à valider/)).toBeVisible();
  await page.getByRole("button", { name: "Valider (envoi simulé)" }).first().click();
  await expect(page.getByText(/Simulé/).first()).toBeVisible();
  await page.getByRole("row", { name: /Relance de devis/ }).getByRole("button", { name: "Avancer l'échéance" }).first().click();
  await expect(page.getByRole("row", { name: /Relance de devis.*Simulé/ }).first()).toBeVisible();
  await page.goto(`${ORG}/tarification`);
  const sim = page.locator("section").filter({ hasText: "Tester un calcul" }).last();
  await sim.getByLabel(/Surface/).fill("400");
  await sim.getByLabel(/Fréquence/).selectOption({ label: "1 fois par mois" });
  await expect(sim.getByText(/65,00\s€ HT/)).toBeVisible();
});

test("visite : proposition, réservation par le prospect, compte rendu", async ({ page, browser }) => {
  await login(page);
  await page.goto(`${ORG}/demandes?q=Alpha&vue=tableau`);
  await page.getByRole("link", { name: /Cabinet Fictif Alpha|DEM-/ }).first().click();
  await page.getByText("Proposer des créneaux au prospect").click();
  await page.locator('input[name="slot"]').nth(1).check();
  await page.locator('input[name="slot"]').nth(3).check();
  await page.getByRole("button", { name: /Proposer|Envoyer/ }).click();
  await expect(page.getByText(/Créneaux proposés/).first()).toBeVisible();
  await page.goto(`${ORG}/communications`);
  const link = (await page.locator("main").textContent())!.match(/http:\/\/localhost:3000\/rdv\/[\w.-]+/)![0];
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await visitor.getByRole("radio").first().check();
  await visitor.getByRole("button", { name: "Confirmer ce créneau" }).click();
  await expect(visitor.getByText(/Visite confirmée/)).toBeVisible();
  await page.goto(`${ORG}/rendez-vous`);
  await page.getByRole("row", { name: /Alpha/ }).getByRole("link").first().click();
  await page.getByLabel("Constat de visite").fill("Surface contrôlée.");
  await page.getByLabel(/Surface/).last().fill("190");
  await page.getByRole("button", { name: "Enregistrer le compte rendu" }).click();
  await expect(page.getByText("Effectué").first()).toBeVisible();
});

test("mobile : aucun débordement, menu utilisable", async ({ browser }) => {
  const page = await (await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined } as never)).newPage();
  await login(page);
  for (const u of ["", "/demandes", "/devis", "/rendez-vous", "/communications", "/automatisations", "/tarification", "/parametres", "/integrations", "/formulaires"]) {
    await page.goto(ORG + u);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), u).toBeLessThanOrEqual(0);
  }
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page.getByRole("link", { name: "Devis", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Devis", exact: true })).toBeVisible();
});

test("sans session, l'administration est fermée", async ({ page, request }) => {
  await page.goto(`${ORG}/demandes`);
  await expect(page).toHaveURL(/connexion/);
  expect((await request.get("/api/quotes/00000000-0000-4000-8000-000000000000/pdf")).status()).toBeGreaterThanOrEqual(400);
  expect((await request.post("/api/automation/tick")).status()).toBe(401);
});
