"use client";
import Link from "next/link";
import { startTransition, useOptimistic, useState } from "react";
import { setRequestStatus } from "@/actions/requests";
import { Badge } from "@/components/ui";
import { STATUS_LABELS } from "@/core/labels";
import { REQUEST_STATUSES, type RequestStatus } from "@/core/types";
import { cn } from "@/lib/cn";

export interface CardData { id: string; reference: string; title: string; service: string | null; status: RequestStatus; completeness: number; urgent: boolean; review: boolean; duplicate: boolean; assignee: string | null; date: string }

export function Kanban({ org, cards, editable }: { org: string; cards: CardData[]; editable: boolean }) {
  const [items, move] = useOptimistic(cards, (s, { id, status }: { id: string; status: RequestStatus }) => s.map((c) => (c.id === id ? { ...c, status } : c)));
  const [error, setError] = useState("");
  const [over, setOver] = useState<string | null>(null);

  const change = (id: string, status: RequestStatus) => startTransition(async () => {
    if (items.find((c) => c.id === id)?.status === status) return;
    move({ id, status });
    const f = new FormData();
    f.set("org", org); f.set("id", id); f.set("status", status);
    const r = await setRequestStatus({}, f);
    setError(r.error ?? "");
  });
  return (
    <div>
      <p aria-live="polite" className="mb-2 text-sm text-destructive empty:hidden">{error}</p>
      <div className="relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8">
        {REQUEST_STATUSES.map((s) => {
          const col = items.filter((c) => c.status === s);
          return (
            <section key={s} aria-label={STATUS_LABELS[s]} className={cn("w-64 shrink-0 snap-start rounded-lg bg-secondary/70 p-2", over === s && "ring-2 ring-primary")}
              onDragOver={(e) => { if (editable) { e.preventDefault(); setOver(s); } }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (cards.some((c) => c.id === id)) change(id, s); }}>
              <h2 className="flex items-center justify-between px-1.5 py-1 text-[13px] font-medium">{STATUS_LABELS[s]}<span className="text-muted-foreground tabular-nums">{col.length}</span></h2>
              <ul className="mt-1 min-h-16 space-y-2">{col.map((c) => (
                <li key={c.id} draggable={editable} onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; }} className={cn("rounded-md border bg-card p-3", editable && "cursor-grab active:cursor-grabbing")}>
                  <Link href={`/app/${org}/demandes/${c.id}`} className="block font-medium hover:underline" draggable={false}>{c.title}</Link>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{c.service ?? "Prestation à préciser"}</p>
                  {c.urgent || c.review || c.duplicate ? <p className="mt-2 flex flex-wrap gap-1">{c.urgent ? <Badge tone="red">Urgent</Badge> : null}{c.duplicate ? <Badge tone="amber">Doublon possible</Badge> : c.review ? <Badge tone="amber">À contrôler</Badge> : null}</p> : null}
                  <p className="mt-2 flex justify-between text-xs text-muted-foreground"><span>{c.reference}</span><span>{c.date}</span></p>
                  {c.completeness < 100 ? <p className="mt-1 text-xs text-muted-foreground">Complète à {c.completeness} %</p> : null}
                  {editable ? <label className="mt-2 block"><span className="sr-only">Déplacer {c.reference}</span>
                    <select value={c.status} onChange={(e) => change(c.id, e.target.value as RequestStatus)} className="w-full rounded border border-border bg-card px-1.5 py-1 text-xs">{REQUEST_STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABELS[x]}</option>)}</select></label> : null}
                </li>))}</ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
