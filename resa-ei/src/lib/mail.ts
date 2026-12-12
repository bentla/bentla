import type { Booking, Settings } from "./data";
import { fmtTime } from "./slots";
import { longDate, eur } from "./format";

async function send(to: string, subject: string, text: string, from: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return; // e-mails désactivés : l'app fonctionne sans
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
    });
  } catch (e) {
    console.error("[mail] échec d'envoi", e);
  }
}

const siteUrl = () => (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export async function notifyBooking(b: Booking, s: Settings) {
  const from = process.env.MAIL_FROM || `${s.business_name} <onboarding@resend.dev>`;
  const when = `${longDate(b.date)} à ${fmtTime(b.start_min)}`;
  const manage = `${siteUrl()}/reservation/${b.token}`;
  await send(
    b.customer_email,
    `Votre rendez-vous du ${longDate(b.date)}`,
    `Bonjour ${b.customer_name},\n\nVotre rendez-vous est confirmé.\n\n${b.service_name} (${b.duration_min} min, ${eur(b.price_cents)})\n${when}\n${s.address ? s.address + "\n" : ""}\nPour consulter ou annuler : ${manage}\n\nÀ bientôt,\n${s.business_name}`,
    from,
  );
  if (s.email) {
    await send(
      s.email,
      `Nouvelle réservation : ${b.customer_name}, ${longDate(b.date)} ${fmtTime(b.start_min)}`,
      `${b.customer_name} (${b.customer_phone}, ${b.customer_email})\n${b.service_name}, ${when}\n${b.note ? "Note : " + b.note : ""}`,
      from,
    );
  }
}

export async function notifyCancel(b: Booking, s: Settings) {
  const from = process.env.MAIL_FROM || `${s.business_name} <onboarding@resend.dev>`;
  await send(
    b.customer_email,
    `Rendez-vous annulé : ${longDate(b.date)}`,
    `Bonjour ${b.customer_name},\n\nVotre rendez-vous « ${b.service_name} » du ${longDate(b.date)} à ${fmtTime(b.start_min)} est annulé.\nVous pouvez reprendre rendez-vous sur ${siteUrl()}/reserver\n\n${s.business_name}`,
    from,
  );
}
