"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { CircleCheck } from "lucide-react";
import { DynamicForm } from "@/components/dynamic-form";
import type { FieldDef } from "@/core/types";

declare global { interface Window { turnstile?: { render(el: HTMLElement, o: { sitekey: string; callback(t: string): void }): string; reset(id?: string): void } } }

export function PublicForm({ formKey, token, fields, steps, accent, privacy, siteKey }: { formKey: string; token: string; fields: FieldDef[]; steps: string[]; accent: string; privacy: string; siteKey?: string }) {
  const [done, setDone] = useState<{ message: string; reference?: string } | null>(null);
  const [idempotency] = useState(() => crypto.randomUUID());
  const trap = useRef<HTMLInputElement>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const captcha = useRef<string | undefined>(undefined);

  // Intégration en iframe : la page parente ajuste la hauteur. Seule la hauteur est transmise.
  useEffect(() => {
    if (window.parent === window) return;
    const send = () => window.parent.postMessage({ type: "adv-form-height", height: Math.ceil(document.documentElement.getBoundingClientRect().height) }, "*");
    const o = new ResizeObserver(send);
    o.observe(document.body);
    send();
    return () => o.disconnect();
  }, []);

  const post = (path: string, body: object) => fetch(`/api/public/forms/${formKey}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const upload = useCallback(async (file: File) => {
    const res = await fetch(`/api/public/forms/${formKey}/uploads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: file.name, mime: file.type, size: file.size }) });
    const r = await res.json();
    if (!res.ok) throw new Error(r.error);
    const put = await fetch(r.url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    if (!put.ok) throw new Error("Le fichier n'a pas pu être envoyé.");
    return { id: r.id as string, name: file.name };
  }, [formKey]);

  if (done) return (
    <div role="status" className="py-10 text-center">
      <CircleCheck className="mx-auto size-10 text-emerald-700" aria-hidden />
      <p className="mt-4 text-lg font-semibold">{done.message}</p>
      {done.reference ? <p className="mt-1 text-muted-foreground">Référence : {done.reference}</p> : null}
    </div>
  );
  return (
    <>
      <div className="absolute -left-[9999px]" aria-hidden><label>Ne pas remplir<input ref={trap} tabIndex={-1} autoComplete="off" name="website" /></label></div>
      <DynamicForm fields={fields} steps={steps} accent={accent} submitLabel="Envoyer ma demande" upload={upload}
        onSubmit={async (answers, attachments) => {
          const res = await post("submissions", { answers, attachments, token, website: trap.current?.value ?? "", turnstile: captcha.current, idempotency_key: idempotency });
          const r = await res.json();
          if (!res.ok) { window.turnstile?.reset(); return { ok: false, error: r.error, fields: r.fields }; }
          setDone(r);
          return { ok: true };
        }} />
      {siteKey ? <><div ref={challenge} className="mt-4" /><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => { if (challenge.current && !challenge.current.hasChildNodes()) window.turnstile?.render(challenge.current, { sitekey: siteKey, callback: (t) => { captcha.current = t; } }); }} /></> : null}
      {privacy ? <p className="mt-6 text-xs text-muted-foreground">{privacy}</p> : null}
    </>
  );
}
