import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { cancelBooking, getBookingByToken, getSettings } from "@/lib/data";
import { notifyCancel } from "@/lib/mail";
import { eur, longDate } from "@/lib/format";
import { fmtTime } from "@/lib/slots";

export const metadata: Metadata = { title: "Votre rendez-vous", robots: { index: false } };
export const dynamic = "force-dynamic";

async function cancel(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const res = await cancelBooking(token);
  if (res === "ok") {
    const b = await getBookingByToken(token);
    if (b) void notifyCancel(b, await getSettings());
  }
  redirect(`/reservation/${token}${res === "too_late" ? "?tard=1" : ""}`);
}

export default async function Page({
  params, searchParams,
}: { params: Promise<{ token: string }>; searchParams: Promise<{ nouveau?: string; tard?: string; annuler?: string }> }) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const b = await getBookingByToken(token);
  if (!b) notFound();
  const s = await getSettings();
  const cancelled = b.status === "cancelled";

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      {sp.nouveau && !cancelled && (
        <p role="status" className="rounded-xl bg-success-soft px-4 py-3 font-medium text-success">
          Rendez-vous confirmé. Gardez cette page : elle vous permet de l&apos;annuler.
        </p>
      )}
      {cancelled && <p role="status" className="rounded-xl bg-danger-soft px-4 py-3 font-medium text-danger">Ce rendez-vous est annulé.</p>}
      {sp.tard && !cancelled && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">
          L&apos;annulation en ligne n&apos;est plus possible à moins de {s.cancel_hours} h du rendez-vous.
          {s.phone ? ` Appelez-nous au ${s.phone}.` : " Contactez-nous directement."}
        </p>
      )}

      <h1 className="mt-6 text-3xl font-semibold">Votre rendez-vous</h1>
      <dl className="card mt-5 divide-y divide-line">
        {[
          ["Prestation", `${b.service_name} · ${b.duration_min} min`],
          ["Quand", `${longDate(b.date)} à ${fmtTime(b.start_min)}`],
          ["Prix", eur(b.price_cents)],
          ["Au nom de", b.customer_name],
          ...(s.address ? [["Lieu", s.address]] : []),
        ].map(([k, v]) => (
          <div key={k} className="grid grid-cols-[7rem_1fr] gap-3 px-4 py-3">
            <dt className="text-muted">{k}</dt>
            <dd className="whitespace-pre-line font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-wrap gap-3">
        {!cancelled && !sp.annuler && (
          <Link href={`/reservation/${token}?annuler=1`} className="btn btn-danger">Annuler ce rendez-vous</Link>
        )}
        {!cancelled && sp.annuler && (
          <form action={cancel} className="card w-full p-4">
            <input type="hidden" name="token" value={token} />
            <p className="font-medium">Confirmer l&apos;annulation ? Le créneau sera libéré.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="submit" className="btn btn-danger">Oui, annuler</button>
              <Link href={`/reservation/${token}`} className="btn btn-ghost">Non, garder</Link>
            </div>
          </form>
        )}
        <Link href="/reserver" className="btn btn-ghost">{cancelled ? "Reprendre rendez-vous" : "Prendre un autre rendez-vous"}</Link>
      </div>
    </div>
  );
}
