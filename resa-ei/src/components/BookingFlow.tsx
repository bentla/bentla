"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Svc = { id: number; name: string; description: string; duration_min: number; price: string };

const fmtDay = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, dd)));
};
const fmtMonth = (d: string) => {
  const [y, m] = d.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
};
const fmtLong = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, dd)));
};
const fmtTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}h${String(min % 60).padStart(2, "0")}`;

export default function BookingFlow({ services, initialServiceId }: { services: Svc[]; initialServiceId?: number }) {
  const router = useRouter();
  const [serviceId, setServiceId] = useState<number | null>(
    services.some((s) => s.id === initialServiceId) ? (initialServiceId as number) : null,
  );
  const [days, setDays] = useState<string[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<number[] | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [showAllDays, setShowAllDays] = useState(false);
  const [loadErr, setLoadErr] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", note: "", website: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState("");
  const dateRef = useRef<HTMLHeadingElement>(null);
  const timeRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLHeadingElement>(null);

  const service = services.find((s) => s.id === serviceId) ?? null;

  useEffect(() => {
    if (!serviceId) return;
    let cancelled = false;
    setDays(null); setDate(null); setSlots(null); setStart(null); setLoadErr(""); setShowAllDays(false);
    fetch(`/api/days?serviceId=${serviceId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!cancelled) setDays(d.days); })
      .catch(() => { if (!cancelled) setLoadErr("Impossible de charger les disponibilités. Réessayez."); });
    return () => { cancelled = true; };
  }, [serviceId]);

  useEffect(() => {
    if (!serviceId || !date) return;
    let cancelled = false;
    setSlots(null); setStart(null); setLoadErr("");
    fetch(`/api/slots?serviceId=${serviceId}&date=${date}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!cancelled) setSlots(d.slots); })
      .catch(() => { if (!cancelled) setLoadErr("Impossible de charger les horaires. Réessayez."); });
    return () => { cancelled = true; };
  }, [serviceId, date]);

  const visibleDays = useMemo(() => (days ? (showAllDays ? days : days.slice(0, 14)) : []), [days, showAllDays]);
  const byMonth = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const d of visibleDays) { const k = d.slice(0, 7); m.set(k, [...(m.get(k) ?? []), d]); }
    return [...m.entries()];
  }, [visibleDays]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !date || start === null || submitting) return;
    setSubmitting(true); setErrors({}); setFormMsg("");
    try {
      const res = await fetch("/api/book", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId, date, startMin: start, ...form }),
      });
      const data = await res.json();
      if (res.ok && data.token) { router.push(`/reservation/${data.token}?nouveau=1`); return; }
      if (res.status === 422) setErrors(data.errors ?? {});
      else {
        setFormMsg(data.error ?? "Une erreur est survenue.");
        if (res.status === 409) {
          setStart(null);
          fetch(`/api/slots?serviceId=${serviceId}&date=${date}`).then((r) => r.json()).then((d) => setSlots(d.slots)).catch(() => {});
        }
      }
    } catch {
      setFormMsg("Connexion impossible. Vérifiez votre réseau et réessayez.");
    }
    setSubmitting(false);
  }

  const focusNext = (r: React.RefObject<HTMLHeadingElement | null>) => setTimeout(() => r.current?.focus(), 50);

  return (
    <div className="space-y-10">
      {/* 1. Prestation */}
      <section aria-labelledby="h-prestation">
        <h2 id="h-prestation" className="text-xl font-semibold">1. Choisissez une prestation</h2>
        <div role="radiogroup" aria-labelledby="h-prestation" className="mt-4 grid gap-3 sm:grid-cols-2">
          {services.map((s) => {
            const on = s.id === serviceId;
            return (
              <button
                key={s.id} type="button" role="radio" aria-checked={on}
                onClick={() => { setServiceId(s.id); focusNext(dateRef); }}
                className={`card p-4 text-left min-h-[44px] transition-colors ${on ? "border-primary bg-primary-soft ring-2 ring-primary" : "hover:border-primary"}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{s.name}</span>
                  <span className="font-semibold whitespace-nowrap">{s.price}</span>
                </span>
                <span className="block text-sm text-muted">{s.duration_min} min</span>
                {s.description && <span className="mt-1 block text-sm">{s.description}</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Date */}
      {service && (
        <section aria-labelledby="h-date">
          <h2 id="h-date" ref={dateRef} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold outline-none">2. Choisissez un jour</h2>
          <div aria-live="polite">
            {loadErr && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-danger">{loadErr}</p>}
            {days === null && !loadErr && <p className="mt-3 text-muted">Chargement des disponibilités…</p>}
            {days && days.length === 0 && (
              <p className="mt-3 rounded-lg bg-primary-soft px-3 py-3">
                Aucune disponibilité pour le moment. Revenez bientôt ou contactez-nous directement.
              </p>
            )}
          </div>
          {byMonth.map(([month, list]) => (
            <div key={month} className="mt-4">
              <h3 className="text-base font-semibold capitalize font-sans">{fmtMonth(list[0])}</h3>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                {list.map((d) => (
                  <button
                    key={d} type="button" aria-pressed={d === date}
                    onClick={() => { setDate(d); focusNext(timeRef); }}
                    className={`min-h-[44px] rounded-xl border px-2 py-2 text-sm font-medium capitalize transition-colors ${d === date ? "border-primary bg-primary text-white" : "border-line bg-white hover:border-primary"}`}
                  >
                    {fmtDay(d)}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {days && days.length > 14 && !showAllDays && (
            <button type="button" onClick={() => setShowAllDays(true)} className="btn btn-ghost mt-4">Voir plus de dates</button>
          )}
        </section>
      )}

      {/* 3. Heure */}
      {service && date && (
        <section aria-labelledby="h-heure">
          <h2 id="h-heure" ref={timeRef} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold outline-none">
            3. Choisissez une heure <span className="font-sans text-base font-normal text-muted">· {fmtLong(date)}</span>
          </h2>
          <div aria-live="polite">
            {slots === null && !loadErr && <p className="mt-3 text-muted">Chargement des horaires…</p>}
            {slots && slots.length === 0 && <p className="mt-3 text-muted">Plus de créneau ce jour-là. Choisissez un autre jour.</p>}
          </div>
          {slots && slots.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
              {slots.map((m) => (
                <button
                  key={m} type="button" aria-pressed={m === start}
                  onClick={() => { setStart(m); focusNext(formRef); }}
                  className={`min-h-[44px] rounded-xl border px-2 py-2 text-sm font-medium transition-colors ${m === start ? "border-primary bg-primary text-white" : "border-line bg-white hover:border-primary"}`}
                >
                  {fmtTime(m)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. Coordonnées */}
      {service && date && start !== null && (
        <section aria-labelledby="h-coord">
          <h2 id="h-coord" ref={formRef} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold outline-none">4. Vos coordonnées</h2>
          <p className="mt-2 rounded-lg bg-primary-soft px-3 py-2 text-[15px]">
            <strong>{service.name}</strong> · {fmtLong(date)} à {fmtTime(start)} · {service.duration_min} min · {service.price}
          </p>
          <form onSubmit={submit} noValidate className="mt-4 space-y-4">
            <div className="field">
              <label htmlFor="name">Nom et prénom</label>
              <input id="name" className="input" autoComplete="name" required value={form.name}
                aria-invalid={!!errors.name} aria-describedby={errors.name ? "e-name" : undefined}
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
              {errors.name && <p id="e-name" className="text-sm text-danger">{errors.name}</p>}
            </div>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" className="input" autoComplete="email" inputMode="email" required value={form.email}
                aria-invalid={!!errors.email} aria-describedby={errors.email ? "e-email" : "h-email"}
                onChange={(e) => setForm({ ...form, email: e.target.value })} />
              {errors.email ? <p id="e-email" className="text-sm text-danger">{errors.email}</p> : <p id="h-email" className="hint">Pour recevoir votre confirmation.</p>}
            </div>
            <div className="field">
              <label htmlFor="phone">Téléphone</label>
              <input id="phone" type="tel" className="input" autoComplete="tel" inputMode="tel" required value={form.phone}
                aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "e-phone" : undefined}
                onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              {errors.phone && <p id="e-phone" className="text-sm text-danger">{errors.phone}</p>}
            </div>
            <div className="field">
              <label htmlFor="note">Message <span className="font-normal text-muted">(facultatif)</span></label>
              <textarea id="note" rows={3} maxLength={500} className="input" value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </div>
            {/* Champ piège : invisible pour les humains, rempli par les robots */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label htmlFor="website">Ne pas remplir</label>
              <input id="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </div>
            {(formMsg || errors.form) && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-danger">{formMsg || errors.form}</p>}
            <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={submitting}>
              {submitting ? "Réservation en cours…" : "Confirmer le rendez-vous"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
