import { listClosures, listHours } from "@/lib/data";
import { WEEKDAYS, hhmm, shortDate } from "@/lib/format";
import { addClosure, removeClosure, saveHours } from "../../actions";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const [sp, hours, closures] = await Promise.all([searchParams, listHours(), listClosures()]);
  const errDay = sp.erreur && /^\d$/.test(sp.erreur) ? Number(sp.erreur) : null;
  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-semibold">Horaires</h1>
      {sp.ok && <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-success">Enregistré.</p>}
      {errDay !== null && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">
          {WEEKDAYS[errDay]} : l&apos;heure de fin doit suivre l&apos;heure de début, et les deux plages ne doivent pas se chevaucher. Rien n&apos;a été enregistré.
        </p>
      )}
      {sp.erreur === "date" && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">Date invalide.</p>}

      <form action={saveHours} className="card p-4">
        <p className="text-sm text-muted">Deux plages par jour (matin / après-midi). Laissez vide pour un jour fermé.</p>
        <div className="mt-4 space-y-3">
          {WEEKDAYS.map((label, wd) => {
            const day = hours.filter((h) => h.weekday === wd);
            return (
              <fieldset key={wd} className="grid items-center gap-2 sm:grid-cols-[7rem_1fr_1fr]">
                <legend className="sr-only">{label}</legend>
                <span className="font-medium" aria-hidden="true">{label}</span>
                {[1, 2].map((slot) => {
                  const r = day[slot - 1];
                  return (
                    <div key={slot} className="flex items-center gap-2">
                      <input aria-label={`${label}, plage ${slot}, début`} type="time" name={`d${wd}_${slot}_start`} defaultValue={r ? hhmm(r.start_min) : ""} className="input" />
                      <span aria-hidden="true">–</span>
                      <input aria-label={`${label}, plage ${slot}, fin`} type="time" name={`d${wd}_${slot}_end`} defaultValue={r ? hhmm(r.end_min) : ""} className="input" />
                    </div>
                  );
                })}
              </fieldset>
            );
          })}
        </div>
        <button className="btn btn-primary mt-5">Enregistrer les horaires</button>
      </form>

      <section aria-labelledby="fermetures">
        <h2 id="fermetures" className="text-xl font-semibold">Jours de fermeture exceptionnelle</h2>
        <form action={addClosure} className="card mt-3 flex flex-wrap items-end gap-3 p-4">
          <div className="field"><label htmlFor="cdate">Date</label><input id="cdate" name="date" type="date" required className="input" /></div>
          <div className="field grow"><label htmlFor="creason">Motif (facultatif)</label><input id="creason" name="reason" maxLength={80} className="input" /></div>
          <button className="btn btn-primary">Ajouter</button>
        </form>
        {closures.length > 0 && (
          <ul className="card mt-3 divide-y divide-line">
            {closures.map((c) => (
              <li key={c.date} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="capitalize">{shortDate(c.date)} {c.date.slice(0, 4)}{c.reason ? ` · ${c.reason}` : ""}</span>
                <form action={removeClosure}><input type="hidden" name="date" value={c.date} /><button className="btn btn-ghost !min-h-[40px] text-sm" aria-label={`Retirer la fermeture du ${c.date}`}>Retirer</button></form>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted">Les rendez-vous déjà pris ce jour-là ne sont pas annulés automatiquement : vérifiez-les dans « Réservations ».</p>
      </section>
    </div>
  );
}
