// Données de démonstration : npm run seed. Ne touche pas aux données existantes si des prestations existent déjà.
import { q, run, ready } from "../src/lib/db";

async function main() {
  await ready();
  const [n] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM services");
  if (Number(n.n) > 0) { console.log("Des prestations existent déjà : seed ignoré."); return; }
  // Données de DÉMO pour CamyBeauty : prestations, prix et horaires sont des exemples à remplacer
  // par les vrais dans l'admin avant la mise en ligne. Adresse, téléphone, e-mail et SIRET restent vides.
  await run(`UPDATE settings SET business_name='CamyBeauty', tagline='Votre moment beauté, réservé en 1 minute',
    description='Soins du visage, épilation et beauté des mains, sur rendez-vous.' WHERE id=1`);
  const svc: [string, string, number, number][] = [
    ["Soin du visage", "Nettoyage, gommage et masque adaptés à votre peau.", 60, 5500],
    ["Épilation", "Prestation à la carte, tarif selon la zone.", 30, 0],
    ["Beauté des mains", "Limage, soin des cuticules et pose de vernis.", 45, 3500],
    ["Beauté des pieds", "Soin complet des pieds avec pose de vernis.", 60, 4500],
  ];
  for (const [i, [name, d, dur, price]] of svc.entries())
    await run("INSERT INTO services (name, description, duration_min, price_cents, position) VALUES (?,?,?,?,?)", [name, d, dur, price, i + 1]);
  for (const wd of [1, 2, 3, 4]) { // mardi → vendredi
    await run("INSERT INTO opening_hours (weekday, start_min, end_min) VALUES (?,?,?)", [wd, 9 * 60, 12 * 60]);
    await run("INSERT INTO opening_hours (weekday, start_min, end_min) VALUES (?,?,?)", [wd, 14 * 60, 18 * 60]);
  }
  await run("INSERT INTO opening_hours (weekday, start_min, end_min) VALUES (5, 600, 960)");
  console.log("Seed OK.");
}
main().catch((e) => { console.error(e); process.exit(1); });
