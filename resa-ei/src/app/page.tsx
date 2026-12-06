import Link from "next/link";
import { getSettings, listServices, listHours } from "@/lib/data";
import { eur, WEEKDAYS, hhmm } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [s, services, hours] = await Promise.all([getSettings(), listServices(), listHours()]);
  const byDay = WEEKDAYS.map((label, wd) => ({
    label,
    ranges: hours.filter((h) => h.weekday === wd).map((h) => `${hhmm(h.start_min)}–${hhmm(h.end_min)}`),
  }));

  return (
    <>
      <section className="mx-auto max-w-5xl px-4 pt-14 pb-12 sm:pt-20">
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl">{s.tagline}</h1>
        {s.description && <p className="mt-5 max-w-xl text-lg text-muted">{s.description}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/reserver" className="btn btn-primary">Prendre rendez-vous</Link>
          {s.phone && <a href={`tel:${s.phone.replace(/\s/g, "")}`} className="btn btn-ghost">{s.phone}</a>}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-14" aria-labelledby="prestations">
        <h2 id="prestations" className="text-2xl font-semibold">Prestations</h2>
        {services.length === 0 ? (
          <p className="mt-4 text-muted">Les prestations arrivent bientôt.</p>
        ) : (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {services.map((sv) => (
              <li key={sv.id} className="card p-5 flex flex-col">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-xl font-semibold">{sv.name}</h3>
                  <p className="font-semibold whitespace-nowrap">{eur(sv.price_cents)}</p>
                </div>
                <p className="mt-1 text-sm text-muted">{sv.duration_min} min</p>
                {sv.description && <p className="mt-3 text-[15px]">{sv.description}</p>}
                <Link href={`/reserver?service=${sv.id}`} className="btn btn-ghost mt-5 self-start" aria-label={`Réserver : ${sv.name}`}>
                  Réserver
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-16 grid gap-6 sm:grid-cols-2" aria-labelledby="infos">
        <div>
          <h2 id="infos" className="text-2xl font-semibold">Comment ça marche</h2>
          <ol className="mt-4 space-y-3 text-[15px]">
            <li><strong>1. Choisissez</strong> votre prestation.</li>
            <li><strong>2. Sélectionnez</strong> un jour et une heure disponibles.</li>
            <li><strong>3. Confirmez</strong> avec vos coordonnées. Vous pouvez annuler depuis votre lien de confirmation.</li>
          </ol>
        </div>
        <div className="card p-5">
          <h2 className="text-xl font-semibold">Horaires et accès</h2>
          <dl className="mt-3 text-[15px] grid grid-cols-[7rem_1fr] gap-y-1">
            {byDay.map((d) => (
              <div key={d.label} className="contents">
                <dt className="text-muted">{d.label}</dt>
                <dd>{d.ranges.length ? d.ranges.join(" · ") : "Fermé"}</dd>
              </div>
            ))}
          </dl>
          {s.address && <p className="mt-4 text-[15px] whitespace-pre-line">{s.address}</p>}
        </div>
      </section>
    </>
  );
}
