"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeVisit, finishUpload, startUpload } from "@/actions/appointments";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import type { Answers, FieldDef } from "@/core/types";

export function ReportForm({ org, id, fields, answers, summary }: { org: string; id: string; fields: FieldDef[]; answers: Answers; summary: string }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, String(answers[f.key] ?? "")])));
  const set = (k: string, v: string) => setValues((x) => ({ ...x, [k]: v }));
  return (
    <ActionForm action={completeVisit} hidden={{ org, id, answers: JSON.stringify(Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ""))) }} className="space-y-4">
      <Field label="Constat de visite" help="Repris dans les notes du devis."><Textarea name="summary" defaultValue={summary} required minLength={3} maxLength={5000} className="min-h-32" /></Field>
      {fields.length ? <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-medium">Valeurs relevées sur place</legend>{fields.map((f) => (
        <Field key={f.key} label={`${f.label}${f.unit ? ` (${f.unit})` : ""}`}>{f.type === "select" ? <Select value={values[f.key]} onChange={(e) => set(f.key, e.target.value)}><option value="">Non relevé</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select> : <Input inputMode="decimal" value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} />}</Field>))}</fieldset> : null}
      <Submit>Enregistrer le compte rendu</Submit>
    </ActionForm>
  );
}

export function VisitFiles({ org, id }: { org: string; id: string }) {
  const router = useRouter();
  const [state, setState] = useState("");
  async function send(list: FileList | null) {
    for (const file of list ?? []) {
      setState(`Envoi de ${file.name}…`);
      try {
        const u = await startUpload(org, id, { name: file.name, mime: file.type, size: file.size });
        if (!u.url || !u.id) { setState(u.error ?? "Fichier refusé."); return; }
        const put = await fetch(u.url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
        const end = put.ok ? await finishUpload(org, u.id) : { error: "Le fichier n'a pas pu être envoyé." };
        if (end.error) { setState(end.error); return; }
      } catch { setState("La connexion a été interrompue. Réessayez."); return; }
    }
    setState("Fichiers ajoutés.");
    router.refresh();
  }
  return <div><Field label="Ajouter des photos ou documents" help="10 Mo maximum par fichier."><input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.docx,.xlsx" onChange={(e) => { void send(e.target.files); }} className="block w-full rounded-md border border-dashed border-input p-3 text-sm file:mr-3 file:rounded file:border-0 file:bg-secondary file:px-3 file:py-1.5" /></Field><p aria-live="polite" className="mt-1 text-[13px]">{state}</p></div>;
}
