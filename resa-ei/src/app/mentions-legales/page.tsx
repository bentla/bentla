import type { Metadata } from "next";
import { getSettings } from "@/lib/data";

export const metadata: Metadata = { title: "Mentions légales" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSettings();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Mentions légales</h1>
      <dl className="mt-6 space-y-3 text-[15px]">
        <div><dt className="font-semibold">Exploitant</dt><dd>{s.legal_name || "À compléter dans l'espace admin"} (entreprise individuelle)</dd></div>
        <div><dt className="font-semibold">SIRET</dt><dd>{s.siret || "À compléter dans l'espace admin"}</dd></div>
        {s.address && <div><dt className="font-semibold">Adresse</dt><dd className="whitespace-pre-line">{s.address}</dd></div>}
        {s.email && <div><dt className="font-semibold">Contact</dt><dd>{s.email}{s.phone ? ` · ${s.phone}` : ""}</dd></div>}
      </dl>
      <h2 className="mt-10 text-xl font-semibold">Données personnelles</h2>
      <p className="mt-2 text-[15px]">
        Les informations saisies lors d&apos;une réservation (nom, e-mail, téléphone, message) servent uniquement à gérer votre
        rendez-vous. Elles ne sont ni revendues ni utilisées à des fins publicitaires. Pour les consulter, les modifier ou les
        supprimer, contactez l&apos;exploitant aux coordonnées ci-dessus.
      </p>
    </div>
  );
}
