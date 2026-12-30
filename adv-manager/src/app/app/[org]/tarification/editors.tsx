"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { savePricingRule } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { ConditionsEditor } from "@/components/conditions-editor";
import { Check, Field, Input, Notice, Select } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { visibleFields } from "@/core/form";
import { euro, priceRequest, quoteTotals, type PricingRule } from "@/core/pricing";
import type { Answers, FieldDef, ServiceDef } from "@/core/types";

const amount = (c?: number) => (c === undefined ? "" : (c / 100).toFixed(2).replace(".", ","));
export function RuleEditor({ slug, serviceId, fields, rule: r }: { slug: string; serviceId: string; fields: FieldDef[]; rule?: PricingRule }) {
  const [model, setModel] = useState(r?.billing_model ?? "per_unit");
  const [frequency, setFrequency] = useState(r?.frequency_field ?? "");
  const [map, setMap] = useState<Record<string, { occurrences: string; period: "once" | "month" }>>(Object.fromEntries(Object.entries(r?.frequencies ?? {}).map(([k, v]) => [k, { ...v, occurrences: String(v.occurrences) }])));
  const [discounts, setDiscounts] = useState((r?.discounts ?? []).map((d) => ({ min: String(d.min_occurrences), percent: String(d.percent) })));
  const [conditions, setConditions] = useState(r?.conditions ?? []);
  const num = (s: string) => Number(s.replace(",", "."));
  const options = fields.find((f) => f.key === frequency)?.options ?? [];
  const frequencies = Object.fromEntries(Object.entries(map).filter(([k, v]) => options.some((o) => o.value === k) && num(v.occurrences) > 0).map(([k, v]) => [k, { occurrences: num(v.occurrences), period: v.period }]));
  return (
    <ActionForm action={savePricingRule} className="space-y-4" hidden={{ org: slug, id: r?.id ?? "", service_id: serviceId, frequencies: JSON.stringify(frequencies), conditions: JSON.stringify(conditions), discounts: JSON.stringify(discounts.map((d) => ({ min_occurrences: num(d.min), percent: num(d.percent) }))) }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom de la règle"><Input name="name" defaultValue={r?.name} required /></Field>
        <Field label="Mode de calcul"><Select name="billing_model" value={model} onChange={(e) => setModel(e.target.value as PricingRule["billing_model"])}><option value="per_unit">À l&apos;unité (m², palette…)</option><option value="hourly">À l&apos;heure</option><option value="flat">Forfait</option></Select></Field>
        <Field label={model === "hourly" ? "Tarif horaire HT (€)" : model === "flat" ? "Forfait HT (€)" : "Prix unitaire HT (€)"}><Input name="unit_price" inputMode="decimal" defaultValue={amount(r?.unit_price_cents)} required /></Field>
        {model === "flat" ? <><input type="hidden" name="quantity_field" value="" /><input type="hidden" name="unit_label" value="forfait" /></> : <>
          <Field label="Quantité donnée par la question"><Select name="quantity_field" defaultValue={r?.quantity_field ?? ""} required><option value="">Choisir…</option>{fields.filter((f) => f.type === "number").map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></Field>
          <Field label="Unité"><Input name="unit_label" defaultValue={r?.unit_label ?? "m²"} required /></Field></>}
        {model === "hourly" ? <Field label="Cadence (unités par heure)" help="Vide si la question donne déjà des heures."><Input name="units_per_hour" inputMode="decimal" defaultValue={r?.units_per_hour ?? ""} /></Field> : <input type="hidden" name="units_per_hour" value="" />}
        <Field label="Coefficient"><Input name="coefficient" inputMode="decimal" defaultValue={r?.coefficient ?? 1} required /></Field>
        <Field label="Déplacement par intervention HT (€)"><Input name="travel_fee" inputMode="decimal" defaultValue={amount(r?.travel_fee_cents ?? 0)} required /></Field>
        <Field label="Minimum par intervention HT (€)"><Input name="minimum" inputMode="decimal" defaultValue={amount(r?.minimum_cents ?? 0)} required /></Field>
        <Field label="TVA (%)"><Input name="vat_rate" inputMode="decimal" defaultValue={r?.vat_rate} required /></Field>
        <Field label="Priorité" help="La règle la plus prioritaire dont les conditions sont remplies s'applique."><Input name="priority" type="number" min={-100} max={100} defaultValue={r?.priority ?? 0} required /></Field>
        <Field label="Question donnant la fréquence"><Select name="frequency_field" value={frequency} onChange={(e) => setFrequency(e.target.value)}><option value="">Intervention unique</option>{fields.filter((f) => f.type === "select").map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></Field>
      </div>
      {frequency ? <fieldset className="space-y-2"><legend className="mb-2 text-[13px] font-medium">Nombre d&apos;interventions par réponse</legend>{options.map((o) => { const v = map[o.value] ?? { occurrences: "", period: "month" as const }; return (
        <div key={o.value} className="flex flex-wrap items-center gap-2"><span className="w-full text-sm sm:w-48">{o.label}</span><Input aria-label={`Interventions : ${o.label}`} className="w-24" inputMode="decimal" value={v.occurrences} onChange={(e) => setMap({ ...map, [o.value]: { ...v, occurrences: e.target.value } })} /><Select aria-label={`Période : ${o.label}`} className="w-36" value={v.period} onChange={(e) => setMap({ ...map, [o.value]: { ...v, period: e.target.value as "once" | "month" } })}><option value="month">par mois</option><option value="once">au total</option></Select></div>); })}</fieldset> : null}
      <div className="space-y-2"><p className="text-[13px] font-medium">Remises selon la fréquence</p>{discounts.map((d, i) => <div key={i} className="flex flex-wrap items-center gap-2 text-sm">Dès<Input aria-label="Interventions minimum" className="w-20" inputMode="decimal" value={d.min} onChange={(e) => setDiscounts(discounts.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} />interventions par mois :<Input aria-label="Remise en pourcentage" className="w-20" inputMode="decimal" value={d.percent} onChange={(e) => setDiscounts(discounts.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))} />%<Button type="button" variant="ghost" size="icon" aria-label="Retirer la remise" onClick={() => setDiscounts(discounts.filter((_, j) => j !== i))}><Trash2 /></Button></div>)}<Button type="button" variant="outline" size="sm" onClick={() => setDiscounts([...discounts, { min: "", percent: "" }])}><Plus />Ajouter une remise</Button></div>
      <div><p className="mb-2 text-[13px] font-medium">Appliquer cette règle si</p><ConditionsEditor value={conditions} onChange={setConditions} fields={fields} empty="Dans tous les cas." /></div>
      <Check name="active" label="Règle active" defaultChecked={r?.active ?? true} />
      <Submit size="sm">Enregistrer la règle</Submit>
    </ActionForm>
  );
}

export function Simulator({ services, rules, fields }: { services: ServiceDef[]; rules: PricingRule[]; fields: FieldDef[] }) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [answers, setAnswers] = useState<Answers>({});
  const service = services.find((s) => s.id === serviceId);
  const own = rules.filter((r) => r.active && r.service_id === serviceId);
  const used = new Set(own.flatMap((r) => [r.quantity_field, r.frequency_field, ...r.conditions.map((c) => c.field)]));
  const roleKey = fields.find((f) => f.role === "service")?.key;
  const all: Answers = { ...answers, ...(roleKey && service ? { [roleKey]: service.key } : {}) };
  const shown = visibleFields(fields, all).filter((f) => used.has(f.key) && f.key !== roleKey);
  const clean = Object.fromEntries([...shown.map((f) => f.key), roleKey ?? ""].map((k) => [k, typeof all[k] === "string" && fields.find((f) => f.key === k)?.type === "number" ? Number(String(all[k]).replace(",", ".")) || undefined : all[k]]));
  const res = priceRequest({ serviceId, serviceName: service?.name ?? "", answers: clean, fields, rules });
  const t = res.ok ? quoteTotals(res.lines) : null;
  return (
    <div className="space-y-3">
      <Field label="Prestation"><Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      {shown.map((f) => <Field key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label}>{f.options.length ? <Select value={String(answers[f.key] ?? "")} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })}><option value="">Choisir…</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select> : <Input inputMode={f.type === "number" ? "decimal" : undefined} value={String(answers[f.key] ?? "")} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })} />}</Field>)}
      <div aria-live="polite">{res.ok && t ? <div className="space-y-2 rounded-md bg-muted p-3"><p className="text-lg font-semibold">{euro(t.net)} HT{res.period === "month" ? " par mois" : ""}</p><p className="text-[13px] text-muted-foreground">{euro(t.total)} TTC · règle « {res.rule.name} »</p><ul className="list-disc space-y-0.5 pl-4 text-[13px]">{res.explanation.map((x) => <li key={x}>{x}</li>)}</ul></div> : !res.ok ? <Notice tone="amber">{res.message}</Notice> : null}</div>
    </div>
  );
}
