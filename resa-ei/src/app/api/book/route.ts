import { NextResponse } from "next/server";
import { createBooking, getSettings } from "@/lib/data";
import { isValidDate } from "@/lib/slots";
import { clientIp, tooMany } from "@/lib/ratelimit";
import { notifyBooking } from "@/lib/mail";

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+\d][\d\s.()-]{7,19}$/;

export async function POST(req: Request) {
  if (tooMany(`book:${clientIp(req.headers)}`, 8, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Trop de demandes. Réessayez plus tard." }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Requête invalide" }, { status: 400 }); }

  if (body.website) return NextResponse.json({ ok: true }); // champ piège pour les robots : on fait semblant

  const serviceId = Number(body.serviceId);
  const startMin = Number(body.startMin);
  const date = String(body.date ?? "");
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const note = String(body.note ?? "").trim().slice(0, 500);

  const errors: Record<string, string> = {};
  if (name.length < 2 || name.length > 80) errors.name = "Indiquez votre nom.";
  if (!EMAIL.test(email) || email.length > 120) errors.email = "Adresse e-mail invalide.";
  if (!PHONE.test(phone)) errors.phone = "Numéro de téléphone invalide.";
  if (!Number.isInteger(serviceId) || !isValidDate(date) || !Number.isInteger(startMin)) errors.form = "Créneau invalide.";
  if (Object.keys(errors).length) return NextResponse.json({ errors }, { status: 422 });

  const res = await createBooking({ serviceId, date, startMin, name, email, phone, note });
  if (!res.ok) {
    return NextResponse.json(
      { error: res.error === "unavailable" ? "Ce créneau vient d'être pris. Choisissez-en un autre." : "Prestation introuvable." },
      { status: res.error === "unavailable" ? 409 : 400 },
    );
  }
  const settings = await getSettings();
  void notifyBooking(res.booking, settings);
  return NextResponse.json({ ok: true, token: res.booking.token });
}
