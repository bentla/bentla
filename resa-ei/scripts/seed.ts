// Données de démonstration : npm run seed. Ne touche pas aux données existantes si des prestations existent déjà.
import { q, run, ready } from "../src/lib/db";

async function main() {
  await ready();
  const [n] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM services");
  if (Number(n.n) > 0) { console.log("Des prestations existent déjà : seed ignoré."); return; }
  await run(`UPDATE settings SET business_name='Institut Exemple', tagline='Un moment pour vous, réservé en 1 minute',
    description='Soins du visage et du corps sur rendez-vous, dans un cadre calme et chaleureux.',
    phone='06 00 00 00 00', email='contact@exemple.fr', address='12 rue des Lilas\n75000 Ville' WHERE id=1`);
  const svc: [string, string, number, number][] = [
    ["Soin du visage", "Nettoyage, gommage, masque adapté à votre peau.", 60, 5500],
    ["Soin express", "Un coup d'éclat en 30 minutes.", 30, 3000],
    ["Épilation", "Prestation à la carte, devis selon la zone.", 30, 0],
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
