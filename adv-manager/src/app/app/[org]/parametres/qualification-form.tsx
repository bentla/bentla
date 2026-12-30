"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveQualification } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { ConditionsEditor } from "@/components/conditions-editor";
import { Check, Field, Input } from "@/components/ui";
import { Button } from "@/components/ui/button";
import type { FieldDef, QualificationConfig } from "@/core/types";

export function QualificationForm({ slug, fields, config, readOnly }: { slug: string; fields: FieldDef[]; config: QualificationConfig; readOnly: boolean }) {
  const [rules, setRules] = useState(config.visit_rules);
  const set = (i: number, p: Partial<(typeof rules)[number]>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <ActionForm action={saveQualification} hidden={{ org: slug, visit_rules: JSON.stringify(rules) }}><fieldset disabled={readOnly} className="space-y-5">
      <div><p className="mb-2 text-[13px] font-medium">Informations indispensables pour chiffrer, en plus des réponses obligatoires</p><div className="grid gap-2 sm:grid-cols-2">{fields.filter((f) => !f.required && f.type !== "files").map((f) => <Check key={f.key} name="required_fields" value={f.key} label={f.label} defaultChecked={config.required_fields.includes(f.key)} />)}</div></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Zones desservies" help="Débuts de code postal séparés par des virgules, par exemple 75, 77, 94. Vide : la zone n'est pas contrôlée."><Input name="zones" defaultValue={config.zones.join(", ")} /></Field>
        <Field label="Urgent si le début est prévu dans (jours)" help="Vide : la date n'est pas prise en compte."><Input name="urgent_within_days" type="number" min={0} max={365} defaultValue={config.urgent_within_days ?? ""} /></Field>
        <Field label="Mots signalant une urgence" className="sm:col-span-2"><Input name="urgent_keywords" defaultValue={config.urgent_keywords.join(", ")} /></Field>
      </div>
      <div className="space-y-3"><p className="text-[13px] font-medium">Demander une visite technique lorsque</p>
        {rules.map((r, i) => <div key={i} className="space-y-3 rounded-md bg-muted p-3"><div className="flex items-end gap-2"><Field label="Motif affiché" className="flex-1"><Input value={r.label} maxLength={120} onChange={(e) => set(i, { label: e.target.value })} /></Field><Button type="button" variant="ghost" size="icon" aria-label="Supprimer cette règle" onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 /></Button></div><ConditionsEditor value={r.conditions} onChange={(conditions) => set(i, { conditions })} fields={fields} empty="Ajoutez au moins une condition." /></div>)}
        <Button type="button" variant="outline" size="sm" onClick={() => setRules([...rules, { label: "", conditions: [] }])}><Plus />Ajouter une règle</Button></div>
      <Submit>Enregistrer</Submit>
    </fieldset></ActionForm>
  );
}
