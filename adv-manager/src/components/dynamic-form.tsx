"use client";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Paperclip, X } from "lucide-react";
import { validateAnswers, visibleFields } from "@/core/form";
import type { Answers, AnswerValue, FieldDef } from "@/core/types";
import { cn } from "@/lib/cn";
import { Checkbox, Input, Select, Textarea } from "./ui";
import { Button } from "./ui/button";

export type SubmitResult = { ok: true; message?: string; reference?: string } | { ok: false; error: string; fields?: Record<string, string> };
interface Uploaded { id: string; name: string }

export function DynamicForm({ fields, steps, initial = {}, submitLabel, enforceRequired = true, upload, onSubmit, accent }: {
  fields: FieldDef[]; steps: string[]; initial?: Answers; submitLabel: string; enforceRequired?: boolean; accent?: string;
  upload?: (file: File) => Promise<Uploaded>; onSubmit: (answers: Answers, files: string[]) => Promise<SubmitResult>;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const uid = useId();

  const visible = useMemo(() => visibleFields(fields, answers).filter((f) => f.type !== "files" || upload), [fields, answers, upload]);
  // Une étape sans question pertinente n'est pas affichée.
  const active = steps.map((title, i) => ({ title, i })).filter(({ i }) => visible.some((f) => f.step === i));
  const pos = Math.min(index, Math.max(0, active.length - 1));
  const current = visible.filter((f) => f.step === active[pos]?.i);
  const last = pos === active.length - 1;

  useEffect(() => { if (moved.current) heading.current?.focus(); }, [pos]);
  const focusFirst = (errs: Record<string, string>) => requestAnimationFrame(() => document.getElementById(`${uid}-${current.find((f) => errs[f.key])?.key}`)?.focus());

  const clearError = (key: string) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)));
  function set(key: string, v: AnswerValue) {
    setAnswers((a) => ({ ...a, [key]: v }));
    clearError(key);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    const { errors: all, answers: clean } = validateAnswers(fields, answers, { enforceRequired });
    const here = Object.fromEntries(Object.entries(all).filter(([k]) => current.some((f) => f.key === k)));
    const fileField = current.find((f) => f.type === "files");
    if (enforceRequired && fileField?.required && !files.length) here[fileField.key] = "Ajoutez au moins un fichier.";
    if (Object.keys(here).length) { setErrors(here); focusFirst(here); return; }
    moved.current = true;
    if (!last) { setIndex(pos + 1); return; }
    setBusy(true);
    try {
      const r = await onSubmit(clean, files.map((f) => f.id));
      if (!r.ok) {
        setMessage(r.error);
        const bad = r.fields ?? all;
        setErrors(bad);
        const step = active.findIndex(({ i }) => visible.some((f) => f.step === i && bad[f.key]));
        if (step >= 0) setIndex(step);
      }
    } catch { setMessage("La connexion a été interrompue. Vos réponses sont conservées, réessayez."); }
    finally { setBusy(false); }
  }
  async function addFiles(list: FileList | null, key: string) {
    if (!list || !upload) return;
    setBusy(true);
    try { for (const f of [...list].slice(0, 5 - files.length)) { const u = await upload(f); setFiles((x) => [...x, u]); } clearError(key); }
    catch (e) { setErrors((x) => ({ ...x, [key]: e instanceof Error ? e.message : "Fichier refusé." })); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} noValidate style={accent ? ({ "--primary": accent, "--ring": accent } as CSSProperties) : undefined}>
      {active.length > 1 ? (
        <div className="mb-6">
          <p className="text-[13px] text-muted-foreground">Étape {pos + 1} sur {active.length}</p>
          <div className="mt-2 flex gap-1.5" aria-hidden>{active.map((_, i) => <span key={i} className={cn("h-1 flex-1 rounded-full", i <= pos ? "bg-primary" : "bg-secondary")} />)}</div>
        </div>
      ) : null}
      <h2 ref={heading} tabIndex={-1} className="mb-4 text-lg font-semibold outline-none">{active[pos]?.title}</h2>
      <div className="grid gap-5 sm:grid-cols-2">
        {current.map((f) => {
          const id = `${uid}-${f.key}`;
          const v = answers[f.key];
          const err = errors[f.key];
          const common = { id, "aria-invalid": err ? true : undefined, "aria-required": f.required, "aria-describedby": err || f.help ? `${id}-d` : undefined, className: "h-11 text-base sm:text-sm" };
          const wide = ["textarea", "files", "multiselect"].includes(f.type) || f.role === "address";
          const label = <>{f.label}{f.unit ? ` (${f.unit})` : ""}{f.required ? <span className="text-destructive" aria-hidden> *</span> : <span className="font-normal text-muted-foreground"> (facultatif)</span>}</>;
          return (
            <div key={f.key} className={cn("space-y-1.5", wide && "sm:col-span-2")}>
              {f.type === "multiselect" ? <p id={`${id}-l`} className="text-sm font-medium">{label}</p> : <label htmlFor={id} className="block text-sm font-medium">{label}</label>}
              {f.type === "textarea" ? <Textarea {...common} className="min-h-28 text-base sm:text-sm" maxLength={5000} value={String(v ?? "")} onChange={(e) => set(f.key, e.target.value)} />
                : f.type === "select" ? <Select {...common} value={String(v ?? "")} onChange={(e) => set(f.key, e.target.value)}><option value="">Choisir…</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                : f.type === "multiselect" ? <div id={id} tabIndex={-1} role="group" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-x-5 gap-y-2">{f.options.map((o) => {
                    const cur = Array.isArray(v) ? v : [];
                    return <label key={o.value} className="flex min-h-8 items-center gap-2"><Checkbox checked={cur.includes(o.value)} onChange={(e) => set(f.key, e.target.checked ? [...cur, o.value] : cur.filter((x) => x !== o.value))} />{o.label}</label>;
                  })}</div>
                : f.type === "files" ? <div className="space-y-2">
                    <input id={id} type="file" multiple disabled={busy || files.length >= 5} accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.docx,.xlsx" onChange={(e) => { void addFiles(e.target.files, f.key); e.target.value = ""; }}
                      className="block w-full rounded-md border border-dashed border-input p-3 text-sm file:mr-3 file:rounded file:border-0 file:bg-secondary file:px-3 file:py-1.5" />
                    {files.map((x) => <p key={x.id} className="flex items-center gap-2 text-sm"><Paperclip className="size-4" aria-hidden />{x.name}<button type="button" aria-label={`Retirer ${x.name}`} onClick={() => setFiles((l) => l.filter((y) => y.id !== x.id))}><X className="size-4" /></button></p>)}
                  </div>
                : <Input {...common} type={f.type === "number" ? "text" : f.type} inputMode={f.type === "number" ? "decimal" : undefined} value={String(v ?? "")} onChange={(e) => set(f.key, e.target.value)}
                    autoComplete={{ contact_name: "name", contact_email: "email", contact_phone: "tel", company_name: "organization", address: "street-address", postal_code: "postal-code" }[f.role as string] ?? "off"} />}
              {err || f.help ? <p id={`${id}-d`} className={cn("text-[13px]", err ? "text-destructive" : "text-muted-foreground")}>{err ?? f.help}</p> : null}
            </div>
          );
        })}
      </div>
      <div aria-live="polite">{message ? <p className="mt-4 text-sm text-destructive">{message}</p> : null}</div>
      <div className="mt-6 flex justify-between gap-3">
        {pos > 0 ? <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => { moved.current = true; setIndex(pos - 1); }}>Retour</Button> : <span />}
        <Button size="lg" disabled={busy}>{busy ? "Patientez…" : last ? submitLabel : "Continuer"}</Button>
      </div>
    </form>
  );
}
