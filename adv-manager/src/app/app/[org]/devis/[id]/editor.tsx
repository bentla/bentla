"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveQuote } from "@/actions/quotes";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { euro, lineTotal, quoteTotals, type QuoteLine } from "@/core/pricing";

type Draft = { key: number; description: string; unit: string; quantity: string; price: string; discount: string; vat: string };
const num = (s: string) => { const n = Number(s.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const show = (n: number) => String(n).replace(".", ",");

export function QuoteEditor({ org, id, quote, items, defaultVat }: { org: string; id: string; quote: { title: string; notes: string; billing_period: string; discount_percent: number; valid_until: string | null }; items: QuoteLine[]; defaultVat: number }) {
  const [lines, setLines] = useState<Draft[]>(() => items.map((i, key) => ({ key, description: i.description, unit: i.unit, quantity: show(i.quantity), price: show(i.unit_price_cents / 100), discount: show(i.discount_percent), vat: show(i.vat_rate) })));
  const [next, setNext] = useState(items.length);
  const [discount, setDiscount] = useState(show(quote.discount_percent));
  const [period, setPeriod] = useState(quote.billing_period);
  const parsed: QuoteLine[] = lines.map((l) => ({ description: l.description, unit: l.unit, quantity: num(l.quantity), unit_price_cents: Math.round(num(l.price) * 100), discount_percent: num(l.discount), vat_rate: num(l.vat) }));
  const t = quoteTotals(parsed, num(discount));
  const edit = (key: number, patch: Partial<Draft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <ActionForm action={saveQuote} hidden={{ org, id, items: JSON.stringify(parsed), discount_percent: String(num(discount)) }} className="@container space-y-5">
      <div className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-4">
        <Field label="Objet" className="@md:col-span-2"><Input name="title" defaultValue={quote.title} maxLength={200} /></Field>
        <Field label="Facturation"><Select name="billing_period" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="once">Montant unique</option><option value="month">Montant mensuel</option></Select></Field>
        <Field label="Valable jusqu'au"><Input name="valid_until" type="date" defaultValue={quote.valid_until ?? ""} required /></Field>
      </div>
      <div className="space-y-3">
        {lines.map((l, i) => (
          <fieldset key={l.key} className="rounded-md border p-3"><legend className="sr-only">Ligne {i + 1}</legend>
            <div className="grid grid-cols-2 gap-3 @lg:grid-cols-[1fr_1.7fr_1.2fr_1fr_1fr_auto_36px] @lg:gap-2 @4xl:grid-cols-[minmax(200px,1fr)_84px_120px_100px_76px_76px_112px_36px] @4xl:items-end">
              <Field label="Désignation" className="col-span-2 @lg:col-span-7 @4xl:col-span-1"><Input value={l.description} onChange={(e) => edit(l.key, { description: e.target.value })} maxLength={1000} /></Field>
              <Field label="Quantité"><Input inputMode="decimal" value={l.quantity} onChange={(e) => edit(l.key, { quantity: e.target.value })} /></Field>
              <Field label="Unité"><Input value={l.unit} onChange={(e) => edit(l.key, { unit: e.target.value })} maxLength={40} /></Field>
              <Field label="Prix HT (€)"><Input inputMode="decimal" value={l.price} onChange={(e) => edit(l.key, { price: e.target.value })} /></Field>
              <Field label="Remise %"><Input inputMode="decimal" value={l.discount} onChange={(e) => edit(l.key, { discount: e.target.value })} /></Field>
              <Field label="TVA %"><Input inputMode="decimal" value={l.vat} onChange={(e) => edit(l.key, { vat: e.target.value })} /></Field>
              <p className="self-end pb-2 text-right font-medium whitespace-nowrap tabular-nums"><span className="sr-only">Total HT </span>{euro(lineTotal(parsed[i]))}</p>
              <Button type="button" variant="ghost" size="icon" className="self-end" aria-label={`Supprimer la ligne ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 /></Button>
            </div>
          </fieldset>))}
        <Button type="button" variant="outline" size="sm" onClick={() => { setLines((ls) => [...ls, { key: next, description: "", unit: "", quantity: "1", price: "", discount: "0", vat: show(defaultVat) }]); setNext(next + 1); }}><Plus />Ajouter une prestation</Button>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Notes affichées sur le devis"><Textarea name="notes" defaultValue={quote.notes} maxLength={5000} className="min-h-28" /></Field>
        <dl className="space-y-1.5 self-end tabular-nums">
          <div className="flex justify-between"><dt>Total HT</dt><dd>{euro(t.subtotal)}</dd></div>
          <div className="flex items-center justify-between gap-4"><dt><label htmlFor="discount">Remise globale (%)</label></dt><dd className="flex items-center gap-3 whitespace-nowrap"><Input id="discount" inputMode="decimal" className="w-20 text-right" value={discount} onChange={(e) => setDiscount(e.target.value)} />- {euro(t.discount)}</dd></div>
          <div className="flex justify-between"><dt>TVA</dt><dd>{euro(t.vat)}</dd></div>
          <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Total TTC{period === "month" ? " par mois" : ""}</dt><dd>{euro(t.total)}</dd></div>
        </dl>
      </div>
      <Submit variant="outline">Enregistrer le brouillon</Submit>
    </ActionForm>
  );
}
