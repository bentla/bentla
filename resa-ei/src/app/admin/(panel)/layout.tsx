import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

const NAV = [
  ["/admin", "Tableau de bord"],
  ["/admin/reservations", "Réservations"],
  ["/admin/services", "Prestations"],
  ["/admin/horaires", "Horaires"],
  ["/admin/parametres", "Paramètres"],
] as const;

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Administration" className="flex flex-wrap gap-1">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-full px-3 py-2.5 text-sm font-medium hover:bg-primary-soft">{label}</Link>
          ))}
        </nav>
        <form action={logout}><button className="btn btn-ghost !min-h-[40px] text-sm">Déconnexion</button></form>
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}
