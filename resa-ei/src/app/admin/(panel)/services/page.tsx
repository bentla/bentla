import { listServices } from "@/lib/data";
import { saveService, deleteService } from "../../actions";

export const dynamic = "force-dynamic";

function Fields({ s }: { s?: { id: number; name: string; description: string; duration_min: number; price_cents: number; active: number } }) {
  const k = s?.id ?? "new";
  return (
    <>
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="field sm:col-span-2">
        <label htmlFor={`n${k}`}>Nom</label>
        <input id={`n${k}`} name="name" required maxLength={80} defaultValue={s?.name} className="input" />
      </div>
      <div className="field">
        <label htmlFor={`d${k}`}>Durée (minutes)</label>
        <input id={`d${k}`} name="duration_min" type="number" min={5} max={600} step={5} required defaultValue={s?.duration_min ?? 60} className="input" />
      </div>
      <div className="field">
        <label htmlFor={`p${k}`}>Prix (€)</label>
        <input id={`p${k}`} name="price" inputMode="decimal" required defaultValue={s ? (s.price_cents / 100).toString().replace(".", ",") : ""} className="input" />
        <p className="hint">0 = « Sur devis »</p>
      </div>
      <div className="field sm:col-span-2">
        <label htmlFor={`x${k}`}>Description</label>
        <textarea id={`x${k}`} name="description" rows={2} maxLength={300} defaultValue={s?.description} className="input" />
      </div>
      <label className="flex items-center gap-2 sm:col-span-2 min-h-[44px]">
        <input type="checkbox" name="active" defaultChecked={s ? !!s.active : true} className="size-5" /> Visible et réservable sur le site
      </label>
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const [sp, services] = await Promise.all([searchParams, listServices(false)]);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-semibold">Prestations</h1>
      {sp.ok && <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-success">Enregistré.</p>}
      {sp.erreur && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">Vérifiez le nom, la durée et le prix.</p>}

      <ul className="space-y-4">
        {services.map((s) => (
          <li key={s.id} className="card p-4">
            <form action={saveService} className="grid gap-4 sm:grid-cols-2">
              <Fields s={s} />
              <div className="flex gap-3 sm:col-span-2">
                <button className="btn btn-primary">Enregistrer</button>
                <button formAction={deleteService} className="btn btn-danger" formNoValidate>Supprimer</button>
              </div>
            </form>
          </li>
        ))}
      </ul>

      <section className="card p-4" aria-labelledby="nouvelle">
        <h2 id="nouvelle" className="text-xl font-semibold">Ajouter une prestation</h2>
        <form action={saveService} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Fields />
          <div className="sm:col-span-2"><button className="btn btn-primary">Ajouter</button></div>
        </form>
      </section>
    </div>
  );
}
