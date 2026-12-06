import Link from "next/link";
import { getSettings, listBookings, listServices } from "@/lib/data";
import { nowIn, fmtTime, dayDiff, addDays } from "@/lib/slots";
import { eur, shortDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSettings();
  const today = nowIn(s.timezone).date;
  const [upcoming, services] = await Promise.all([listBookings({ from: today, status: "confirmed" }), listServices(false)]);
  const todays = upcoming.filter((b) => b.date === today);
  const week = upcoming.filter((b) => dayDiff(today, b.date) <= 6);
  const weekRevenue = week.reduce((n, b) => n + b.price_cents, 0);
  const next = upcoming.slice(0, 8);

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-semibold">Tableau de bord</h1>
      {services.filter((x) => x.active).length === 0 && (
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-danger">
          Aucune prestation active : le site ne peut pas encore prendre de réservation. <Link className="underline" href="/admin/services">Ajouter une prestation</Link>
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          ["Aujourd'hui", String(todays.length), "rendez-vous"],
          ["7 prochains jours", String(week.length), "rendez-vous"],
          ["CA prévu (7 jours)", eur(weekRevenue).replace("Sur devis", "0 €"), "hors prestations sur devis"],
        ].map(([k, v, sub]) => (
          <div key={k} className="card p-5">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="mt-1 font-serif text-3xl font-semibold">{v}</dd>
            <dd className="text-sm text-muted">{sub}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="prochains">
        <div className="flex items-baseline justify-between">
          <h2 id="prochains" className="text-xl font-semibold">Prochains rendez-vous</h2>
          <Link href="/admin/reservations" className="text-sm underline underline-offset-4 py-2">Tout voir</Link>
        </div>
        {next.length === 0 ? (
          <p className="mt-3 text-muted">Aucun rendez-vous à venir.</p>
        ) : (
          <ul className="card mt-3 divide-y divide-line">
            {next.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="font-medium capitalize">{b.date === today ? "Aujourd'hui" : b.date === addDays(today, 1) ? "Demain" : shortDate(b.date)} · {fmtTime(b.start_min)}</p>
                  <p className="text-sm text-muted">{b.customer_name} · {b.service_name}</p>
                </div>
                <a href={`tel:${b.customer_phone.replace(/\s/g, "")}`} className="text-sm underline underline-offset-4 py-2">{b.customer_phone}</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
