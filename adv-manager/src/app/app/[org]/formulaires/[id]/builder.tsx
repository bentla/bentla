"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { saveForm } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { ConditionsEditor } from "@/components/conditions-editor";
import { DynamicForm } from "@/components/dynamic-form";
import { Badge, Card, Check, Field, Input, Select, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { FIELD_ROLES, type FieldDef, type FieldRole, type FieldType } from "@/core/types";

const TYPES: Record<FieldType, string> = { text: "Texte court", textarea: "Texte long", number: "Nombre", select: "Choix unique", multiselect: "Choix multiples", date: "Date", email: "Email", tel: "Téléphone", files: "Fichiers et photos" };
const ROLES: Record<FieldRole, string> = { contact_name: "Nom du contact", contact_email: "Email du contact", contact_phone: "Téléphone", company_name: "Entreprise", address: "Adresse", postal_code: "Code postal (zone d'intervention)", service: "Prestation demandée", frequency: "Fréquence", start_date: "Date souhaitée (urgence)", description: "Description libre" };
const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[_\d]+|_+$/g, "").slice(0, 40);
interface FormRow { id: string; name: string; public_key: string; title: string; intro: string; success_message: string; privacy_notice: string; steps: string[]; accent_color: string; allowed_origins: string[]; published: boolean }

export function FormBuilder({ slug, appUrl, form, initial, services, readOnly }: { slug: string; appUrl: string; form: FormRow; initial: FieldDef[]; services: { key: string; name: string }[]; readOnly: boolean }) {
  const [fields, setFields] = useState(initial);
  const [steps, setSteps] = useState(form.steps);
  const [accent, setAccent] = useState(form.accent_color);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [copied, setCopied] = useState("");

  const patch = (key: string, p: Partial<FieldDef>) => setFields((l) => l.map((f) => (f.key === key ? { ...f, ...p } : f)));
  const move = (key: string, d: -1 | 1) => setFields((l) => {
    const f = l.find((x) => x.key === key)!, same = l.filter((x) => x.step === f.step), other = same[same.indexOf(f) + d];
    return other ? l.map((x) => (x === f ? other : x === other ? f : x)) : l;
  });
  const add = (step: number) => {
    let n = 1; while (fields.some((f) => f.key === `question_${n}`)) n++;
    setFields((l) => [...l, { key: `question_${n}`, label: "Nouvelle question", type: "text", role: null, step, required: false, help: "", unit: "", options: [], visible_if: [] }]);
    setOpen(`question_${n}`);
  };
  const removeStep = (i: number) => { setSteps((s) => s.filter((_, j) => j !== i)); setFields((l) => l.map((f) => (f.step >= i && f.step > 0 ? { ...f, step: f.step - 1 } : f))); };
  const url = `${appUrl}/f/${form.public_key}`;
  const snippets = { Script: `<script src="${appUrl}/embed.js" data-form="${form.public_key}" async></script>`, Iframe: `<iframe src="${url}?embed=1" title="${form.title.replace(/"/g, "&quot;")}" style="width:100%;height:900px;border:0"></iframe>`, Lien: url };
  const ordered = fields.map((f, i) => ({ f, i })).sort((a, b) => a.f.step - b.f.step || a.i - b.i).map(({ f }) => f);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <fieldset disabled={readOnly} className="min-w-0 space-y-5">
        {preview ? (
          <Card title="Aperçu" description="Les conditions s'appliquent comme en ligne. Rien n'est enregistré." action={<Button type="button" variant="outline" size="sm" onClick={() => setPreview(false)}>Revenir à l&apos;édition</Button>}>
            <DynamicForm fields={ordered} steps={steps} accent={accent} submitLabel="Envoyer ma demande" onSubmit={async () => ({ ok: false, error: "Fin de l'aperçu : toutes les réponses sont valides." })} />
          </Card>
        ) : steps.map((title, step) => (
          <Card key={step}>
            <div className="mb-4 flex items-end gap-2"><Field label={`Étape ${step + 1}`} className="flex-1"><Input value={title} maxLength={80} onChange={(e) => setSteps((s) => s.map((x, j) => (j === step ? e.target.value : x)))} /></Field>
              {steps.length > 1 ? <Button type="button" variant="ghost" size="sm" onClick={() => removeStep(step)}>Supprimer l&apos;étape</Button> : null}</div>
            <ul className="space-y-2">{fields.filter((f) => f.step === step).map((f, i, list) => (
              <li key={f.key} className="rounded-md border">
                <div className="flex items-center gap-1 p-1.5 pl-3">
                  <button type="button" aria-expanded={open === f.key} className="flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-left" onClick={() => setOpen(open === f.key ? null : f.key)}>
                    <span className="font-medium">{f.label}</span><span className="text-xs text-muted-foreground">{TYPES[f.type]}</span>{f.required ? <Badge tone="blue">Obligatoire</Badge> : null}{f.visible_if.length ? <Badge tone="violet">Conditionnelle</Badge> : null}
                  </button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Monter ${f.label}`} disabled={i === 0} onClick={() => move(f.key, -1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Descendre ${f.label}`} disabled={i === list.length - 1} onClick={() => move(f.key, 1)}><ArrowDown /></Button>
                </div>
                {open === f.key ? <FieldEditor f={f} fields={fields} steps={steps} services={services} isNew={!initial.some((x) => x.key === f.key)} patch={(p) => patch(f.key, p)}
                  rename={(label) => { const base = slugify(label); const taken = (k: string) => fields.some((x) => x !== f && x.key === k); let k = base || f.key; for (let n = 2; taken(k); n++) k = `${base}_${n}`; setFields((l) => l.map((x) => (x === f ? { ...x, key: k } : { ...x, visible_if: x.visible_if.map((c) => (c.field === f.key ? { ...c, field: k } : c)) }))); setOpen(k); }}
                  remove={() => { setFields((l) => l.filter((x) => x.key !== f.key).map((x) => ({ ...x, visible_if: x.visible_if.filter((c) => c.field !== f.key) }))); setOpen(null); }} /> : null}
              </li>))}</ul>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => add(step)}><Plus />Ajouter une question</Button>
          </Card>
        ))}
        {preview ? null : <Button type="button" variant="outline" disabled={steps.length >= 10} onClick={() => setSteps((s) => [...s, "Nouvelle étape"])}><Plus />Ajouter une étape</Button>}
      </fieldset>

      <div className="space-y-5 xl:sticky xl:top-6">
        <Card title="Réglages"><ActionForm action={saveForm} hidden={{ org: slug, id: form.id, fields: JSON.stringify(ordered), steps: JSON.stringify(steps) }}><fieldset disabled={readOnly} className="space-y-3">
          <Field label="Nom interne"><Input name="name" defaultValue={form.name} required /></Field>
          <Field label="Titre affiché"><Input name="title" defaultValue={form.title} required /></Field>
          <Field label="Introduction"><Textarea name="intro" defaultValue={form.intro} /></Field>
          <Field label="Message après envoi"><Input name="success_message" defaultValue={form.success_message} required /></Field>
          <Field label="Mention sur les données personnelles"><Textarea name="privacy_notice" defaultValue={form.privacy_notice} /></Field>
          <Field label="Couleur principale"><Input name="accent_color" type="color" className="w-20 p-1" value={accent} onChange={(e) => setAccent(e.target.value)} /></Field>
          <Field label="Sites autorisés à l'afficher" help="Un site par ligne, par exemple https://www.exemple.fr. Sans site, le formulaire reste accessible par son lien."><Textarea name="allowed_origins" defaultValue={form.allowed_origins.join("\n")} /></Field>
          <Check name="published" label="Formulaire en ligne" defaultChecked={form.published} />
          <div className="flex flex-wrap gap-2"><Submit>Enregistrer</Submit><Button type="button" variant="outline" onClick={() => setPreview(!preview)}>{preview ? "Éditer" : "Aperçu"}</Button></div>
        </fieldset></ActionForm></Card>
        <Card title="Intégrer à votre site"><div className="space-y-4">{Object.entries(snippets).map(([name, code]) => <div key={name}><div className="mb-1 flex items-center justify-between"><p className="text-[13px] font-medium">{name}</p><Button type="button" variant="ghost" size="sm" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(name))}><Copy />{copied === name ? "Copié" : "Copier"}</Button></div><code className="block rounded-md bg-muted p-2 text-xs break-all">{code}</code></div>)}</div></Card>
      </div>
    </div>
  );
}

function FieldEditor({ f, fields, steps, services, isNew, patch, rename, remove }: { f: FieldDef; fields: FieldDef[]; steps: string[]; services: { key: string; name: string }[]; isNew: boolean; patch: (p: Partial<FieldDef>) => void; rename: (label: string) => void; remove: () => void }) {
  const choice = f.type === "select" || f.type === "multiselect";
  return (
    <div className="space-y-4 border-t p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Intitulé" className="sm:col-span-2"><Input value={f.label} maxLength={200} onChange={(e) => patch({ label: e.target.value })} onBlur={(e) => { if (isNew && f.key.startsWith("question_")) rename(e.target.value); }} /></Field>
        <Field label="Type de réponse"><Select value={f.type} onChange={(e) => patch({ type: e.target.value as FieldType })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Étape"><Select value={f.step} onChange={(e) => patch({ step: Number(e.target.value) })}>{steps.map((s, i) => <option key={i} value={i}>{i + 1}. {s}</option>)}</Select></Field>
        <Field label="Signification" help="Permet à l'application d'utiliser la réponse."><Select value={f.role ?? ""} onChange={(e) => patch({ role: (e.target.value || null) as FieldRole | null })}><option value="">Aucune en particulier</option>{FIELD_ROLES.map((r) => <option key={r} value={r} disabled={fields.some((x) => x !== f && x.role === r)}>{ROLES[r]}</option>)}</Select></Field>
        {f.type === "number" ? <Field label="Unité"><Input value={f.unit ?? ""} maxLength={12} onChange={(e) => patch({ unit: e.target.value })} /></Field> : null}
        <Field label="Aide affichée sous la question" className="sm:col-span-2"><Input value={f.help ?? ""} maxLength={300} onChange={(e) => patch({ help: e.target.value })} /></Field>
      </div>
      <Check label="Réponse obligatoire" checked={f.required} onChange={(e) => patch({ required: e.target.checked })} />
      {choice ? <div className="space-y-2"><p className="text-[13px] font-medium">Choix proposés</p>
        {f.options.map((o, i) => <div key={i} className="flex gap-2"><Input aria-label={`Choix ${i + 1}`} value={o.label} maxLength={160} onChange={(e) => patch({ options: f.options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
          {f.role === "service" ? <Select aria-label={`Prestation du choix ${i + 1}`} value={o.value} onChange={(e) => patch({ options: f.options.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}>{services.some((s) => s.key === o.value) ? null : <option value={o.value}>Prestation à choisir</option>}{services.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select> : null}
          <Button type="button" variant="ghost" size="icon" aria-label={`Retirer ${o.label}`} onClick={() => patch({ options: f.options.filter((_, j) => j !== i) })}><Trash2 /></Button></div>)}
        <Button type="button" variant="outline" size="sm" onClick={() => {
          const s = f.role === "service" ? services.find((x) => !f.options.some((o) => o.value === x.key)) : undefined;
          let n = f.options.length + 1; while (f.options.some((o) => o.value === `choix_${n}`)) n++;
          patch({ options: [...f.options, s ? { value: s.key, label: s.name } : { value: `choix_${n}`, label: `Choix ${n}` }] });
        }}><Plus />Ajouter un choix</Button></div> : null}
      <div><p className="mb-2 text-[13px] font-medium">Afficher cette question si</p><ConditionsEditor value={f.visible_if} onChange={(visible_if) => patch({ visible_if })} fields={fields.filter((x) => x.key !== f.key)} empty="Toujours affichée." /></div>
      <Button type="button" variant="destructive" size="sm" onClick={remove}><Trash2 />Supprimer la question</Button>
    </div>
  );
}
