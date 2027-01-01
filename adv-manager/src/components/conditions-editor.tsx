"use client";
import { Plus, Trash2 } from "lucide-react";
import type { Condition, FieldDef } from "@/core/types";
import { Input, Select } from "./ui";
import { Button } from "./ui/button";

const LABELS = { in: "est", not_in: "n'est pas", gt: "supérieur à", gte: "au moins", lt: "inférieur à", lte: "au plus", contains: "contient", filled: "est renseigné", empty: "est vide" } as const;
type Source = Pick<FieldDef, "key" | "label" | "type" | "options">;
const operators = (f?: Source): (keyof typeof LABELS)[] => f?.type === "number" ? ["gte", "gt", "lte", "lt", "filled", "empty"] : f?.type === "select" || f?.type === "multiselect" ? ["in", "not_in", "filled", "empty"] : ["contains", "filled", "empty"];

/** Conditions cumulatives sur les réponses d'un formulaire, éditables sans syntaxe particulière. */
export function ConditionsEditor({ value, onChange, fields, empty }: { value: Condition[]; onChange: (c: Condition[]) => void; fields: Source[]; empty: string }) {
  const set = (i: number, patch: Partial<Condition>) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const usable = fields.filter((f) => f.type !== "files");
  return (
    <div className="space-y-2">
      {value.length ? null : <p className="text-[13px] text-muted-foreground">{empty}</p>}
      {value.map((c, i) => {
        const f = usable.find((x) => x.key === c.field);
        const op = c.op === "eq" ? "in" : c.op === "neq" ? "not_in" : c.op;
        const list = Array.isArray(c.value) ? c.value : c.value == null ? [] : [String(c.value)];
        return (
          <div key={i} className="flex flex-wrap items-start gap-2 rounded-md border p-2">
            <Select aria-label="Question" className="w-full sm:w-52" value={c.field} onChange={(e) => { const n = usable.find((x) => x.key === e.target.value); set(i, { field: e.target.value, op: operators(n)[0], value: n?.options.length ? [] : "" }); }}>
              {f ? null : <option value={c.field}>Question supprimée</option>}{usable.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </Select>
            <Select aria-label="Comparaison" className="w-40" value={op} onChange={(e) => set(i, { op: e.target.value as Condition["op"], ...(["filled", "empty"].includes(e.target.value) ? { value: undefined } : {}) })}>{operators(f).map((o) => <option key={o} value={o}>{LABELS[o]}</option>)}</Select>
            {op === "filled" || op === "empty" ? null : f?.options.length ? (
              <div className="flex min-w-40 flex-1 flex-wrap gap-x-4 gap-y-1 py-1.5">{f.options.map((o) => <label key={o.value} className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" className="accent-primary" checked={list.includes(o.value)} onChange={(e) => set(i, { op, value: e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value) })} />{o.label}</label>)}</div>
            ) : <Input aria-label="Valeur" className="w-32" inputMode={f?.type === "number" ? "decimal" : undefined} value={String(c.value ?? "")} onChange={(e) => set(i, { value: e.target.value })} />}
            <Button type="button" variant="ghost" size="icon" aria-label="Retirer la condition" className="ml-auto" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        );
      })}
      {usable.length && value.length < 5 ? <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { field: usable[0].key, op: operators(usable[0])[0], value: usable[0].options.length ? [] : "" }])}><Plus />Ajouter une condition</Button> : null}
    </div>
  );
}
