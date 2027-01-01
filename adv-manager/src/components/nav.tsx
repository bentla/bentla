"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Banknote, Building2, CalendarDays, ClipboardList, FileText, FormInput, Inbox, LayoutDashboard, Menu, Plug, Settings, Workflow, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./ui/button";

const GROUPS = [
  [["", "Tableau de bord", LayoutDashboard], ["/demandes", "Demandes de devis", ClipboardList], ["/prospects", "Prospects et entreprises", Building2], ["/devis", "Devis", FileText], ["/rendez-vous", "Rendez-vous", CalendarDays], ["/communications", "Communications", Inbox]],
  [["/automatisations", "Automatisations", Workflow], ["/formulaires", "Formulaires", FormInput], ["/tarification", "Tarification", Banknote], ["/integrations", "Intégrations", Plug], ["/parametres", "Paramètres", Settings]],
] as const;

export function Nav({ slug, counts, children }: { slug: string; counts: Record<string, number>; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const base = `/app/${slug}`;
  return (
    <>
      <Button variant="outline" size="icon" className="lg:hidden" aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</Button>
      <div id="nav" className={cn("w-full lg:flex lg:min-h-0 lg:flex-1 lg:flex-col", open ? "block" : "hidden")}>
        <nav aria-label="Navigation principale" className="space-y-5 py-4 lg:flex-1 lg:overflow-y-auto">
          {GROUPS.map((g, i) => (
            <ul key={i} className="space-y-0.5">{g.map(([href, label, Icon]) => {
              const active = href ? path.startsWith(base + href) : path === base;
              return <li key={href}><Link href={base + href} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)} className={cn("flex min-h-9 items-center gap-3 rounded-md px-3 text-sm", active ? "bg-blue-50 font-medium text-primary" : "text-secondary-foreground hover:bg-muted")}>
                <Icon className="size-4 shrink-0" aria-hidden /><span className="flex-1">{label}</span>{counts[href] ? <span className="rounded bg-amber-100 px-1.5 text-xs font-medium text-amber-900" aria-label={`${counts[href]} à traiter`}>{counts[href]}</span> : null}</Link></li>;
            })}</ul>
          ))}
        </nav>
        {children}
      </div>
    </>
  );
}
