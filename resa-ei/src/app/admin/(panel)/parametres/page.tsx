import { getSettings } from "@/lib/data";
import { saveSettings } from "../../actions";

export const dynamic = "force-dynamic";

function F({ id, label, hint, ...p }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={id} className="input" {...p} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const [sp, s] = await Promise.all([searchParams, getSettings()]);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Paramètres</h1>
      {sp.ok && <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-success">Enregistré.</p>}
      {sp.erreur && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">Fuseau horaire invalide.</p>}
      <form action={saveSettings} className="space-y-8">
        <fieldset className="card grid gap-4 p-4 sm:grid-cols-2">
          <legend className="px-1 text-lg font-semibold">Votre vitrine</legend>
          <F id="business_name" label="Nom de l'activité" defaultValue={s.business_name} required maxLength={80} />
          <F id="tagline" label="Phrase d'accroche" defaultValue={s.tagline} maxLength={140} />
          <div className="field sm:col-span-2">
            <label htmlFor="description">Présentation</label>
            <textarea id="description" name="description" rows={3} maxLength={400} defaultValue={s.description} className="input" />
          </div>
          <F id="phone" label="Téléphone" type="tel" defaultValue={s.phone} />
          <F id="email" label="E-mail (reçoit les nouvelles réservations)" type="email" defaultValue={s.email} />
          <div className="field sm:col-span-2">
            <label htmlFor="address">Adresse</label>
            <textarea id="address" name="address" rows={2} maxLength={200} defaultValue={s.address} className="input" />
          </div>
        </fieldset>

        <fieldset className="card grid gap-4 p-4 sm:grid-cols-2">
          <legend className="px-1 text-lg font-semibold">Mentions légales (EI)</legend>
          <F id="legal_name" label="Nom de l'exploitant" defaultValue={s.legal_name} />
          <F id="siret" label="SIRET" inputMode="numeric" defaultValue={s.siret} />
        </fieldset>

        <fieldset className="card grid gap-4 p-4 sm:grid-cols-2">
          <legend className="px-1 text-lg font-semibold">Règles de réservation</legend>
          <F id="slot_step_min" label="Pas entre deux créneaux (min)" type="number" min={5} max={120} step={5} defaultValue={s.slot_step_min} />
          <F id="buffer_min" label="Battement entre deux clients (min)" type="number" min={0} max={120} step={5} defaultValue={s.buffer_min} hint="Temps de préparation ajouté avant et après chaque rendez-vous." />
          <F id="min_notice_hours" label="Délai minimum avant un rendez-vous (h)" type="number" min={0} max={720} defaultValue={s.min_notice_hours} />
          <F id="max_advance_days" label="Réservation possible jusqu'à (jours)" type="number" min={1} max={365} defaultValue={s.max_advance_days} />
          <F id="cancel_hours" label="Annulation en ligne jusqu'à (h avant)" type="number" min={0} max={720} defaultValue={s.cancel_hours} />
          <F id="timezone" label="Fuseau horaire" defaultValue={s.timezone} hint="Ex. Europe/Paris, Indian/Reunion, America/Martinique" />
        </fieldset>
        <button className="btn btn-primary">Enregistrer</button>
      </form>
    </div>
  );
}
