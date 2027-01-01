import { euro } from "@/core/pricing";
import type { Row } from "@/server/supabase";

export function QuoteLines({ quote: q, items }: { quote: Row<"quotes">; items: Row<"quote_items">[] }) {
  const n = (x: number) => x.toLocaleString("fr-FR");
  const rows: [string, string, boolean?][] = [
    ["Total HT", euro(q.subtotal_cents)],
    ...(q.discount_cents > 0 ? [[`Remise ${n(q.discount_percent)} %`, `- ${euro(q.discount_cents)}`], ["Net HT", euro(q.subtotal_cents - q.discount_cents)]] as [string, string][] : []),
    ["TVA", euro(q.vat_cents)], [`Total TTC${q.billing_period === "month" ? " par mois" : ""}`, euro(q.total_cents), true],
  ];
  return (
    <div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="border-b text-xs text-muted-foreground"><tr><th className="py-2 pr-3 font-medium">Désignation</th><th className="px-3 text-right font-medium">Quantité</th><th className="px-3 text-right font-medium">Prix unitaire HT</th><th className="px-3 text-right font-medium">TVA</th><th className="pl-3 text-right font-medium">Total HT</th></tr></thead>
        <tbody className="divide-y tabular-nums">{items.map((i) => (
          <tr key={i.id}><td className="min-w-40 py-2.5 pr-3 whitespace-pre-wrap">{i.description}{i.discount_percent > 0 ? <span className="block text-xs text-muted-foreground">Remise {n(i.discount_percent)} %</span> : null}</td>
            <td className="px-3 text-right whitespace-nowrap">{n(i.quantity)} {i.unit}</td><td className="px-3 text-right whitespace-nowrap">{euro(i.unit_price_cents)}</td><td className="px-3 text-right whitespace-nowrap">{n(i.vat_rate)} %</td><td className="pl-3 text-right whitespace-nowrap">{euro(i.line_total_cents ?? 0)}</td></tr>))}</tbody>
      </table></div>
      <dl className="mt-4 ml-auto max-w-xs space-y-1 tabular-nums">{rows.map(([l, v, strong]) => <div key={l} className={`flex justify-between gap-6 ${strong ? "border-t pt-2 text-base font-semibold" : ""}`}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}
