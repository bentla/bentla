import Link from "next/link";
import { getSettings, listBookings } from "@/lib/data";
import { nowIn, fmtTime } from "@/lib/slots";
import { eur, longDate } from "@/lib/format";
import { adminCancel } from "../../actions";

export const dynamic = "force-dynamic";

const VUES = [["avenir", "À venir"], ["passees", "Passées"], ["annulees", "Annulées"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string; ok?: string }> }) {
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue! : "avenir";
  const s = await getSettings();
  const today = nowIn(s.timezone).date;
  const all = await listBookings();
  const list =
    vue === "avenir" ? all.filter((b) => b.status === "confirmed" && b.date >= today)
    : vue === "passees" ? all.filter((b) => b.status === "confirmed" && b.date < today).reverse()
    : all.filter((b) => b.status === "cancelled").reverse();

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Réservations</h1>
      {sp.ok && <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-success">Rendez-vous annulé.</p>}
      <nav aria-label="Filtre" className="flex gap-2">
        {VUES.map(([k, label]) => (
          <Link key={k} href={`/admin/reservations?vue=${k}`} aria-current={k === vue ? "page" : undefined}
            className={`rounded-full border px-4 py-2.5 text-sm font-medium ${k === vue ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>
            {label}
          </Link>
        ))}
      </nav>
      {list.length === 0 ? (
        <p className="text-muted">Rien à afficher.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((b) => (
            <li key={b.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold capitalize">{longDate(b.date)} · {fmtTime(b.start_min)}</p>
                  <p>{b.service_name} · {b.duration_min} min · {eur(b.price_cents)}</p>
                  <p className="mt-1 text-sm">{b.customer_name} ·{" "}
                    <a className="underline underline-offset-4" href={`tel:${b.customer_phone.replace(/\s/g, "")}`}>{b.customer_phone}</a> ·{" "}
                    <a className="underline underline-offset-4" href={`mailto:${b.customer_email}`}>{b.customer_email}</a>
                  </p>
                  {b.note && <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-sm">« {b.note} »</p>}
                </div>
                {b.status === "confirmed" && b.date >= today && (
                  <form action={adminCancel} className="flex flex-col items-end gap-2">
                    <input type="hidden" name="token" value={b.token} />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="notify" value="1" defaultChecked className="size-5" /> Prévenir le client
                    </label>
                    <button className="btn btn-danger !min-h-[40px] text-sm">Annuler</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
