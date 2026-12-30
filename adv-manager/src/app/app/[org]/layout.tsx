import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOut } from "@/actions/auth";
import { Nav } from "@/components/nav";
import { Button } from "@/components/ui/button";
import { ROLE_LABELS } from "@/core/labels";
import { getContext } from "@/server/context";
import { must } from "@/server/supabase";

export default async function OrgLayout({ children, params }: LayoutProps<"/app/[org]">) {
  const ctx = await getContext((await params).org);
  const head = { count: "exact", head: true } as const;
  const [mail, runs, reqs, orgs] = await Promise.all([
    ctx.db.from("email_messages").select("id", head).eq("org_id", ctx.org.id).eq("review_status", "pending"), ctx.db.from("workflow_runs").select("id", head).eq("org_id", ctx.org.id).eq("status", "awaiting_approval"),
    ctx.db.from("quote_requests").select("id", head).eq("org_id", ctx.org.id).eq("needs_review", true).not("status", "in", "(accepted,refused)"),
    ctx.db.from("memberships").select("organizations!inner(slug, name)").eq("user_id", ctx.user.id),
  ]);
  const others = must(orgs).map((m) => m.organizations).filter((o) => o.slug !== ctx.org.slug);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Aller au contenu</a>
      <aside className="flex flex-wrap items-center justify-between gap-x-3 border-b bg-card px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:border-r lg:border-b-0">
        <div className="min-w-0 lg:border-b lg:px-3 lg:pb-3"><p className="truncate font-semibold">{ctx.org.name}</p><p className="text-xs text-muted-foreground">ADV Manager</p></div>
        <Nav slug={ctx.org.slug} counts={{ "/communications": mail.count ?? 0, "/automatisations": runs.count ?? 0, "/demandes": reqs.count ?? 0 }}>
          <div className="border-t px-3 pt-3 text-[13px]">
            {others.length ? <details className="mb-2"><summary className="text-muted-foreground">Changer d&apos;entreprise</summary><ul className="py-1">{others.map((o) => <li key={o.slug}><Link className="block py-1 hover:underline" href={`/app/${o.slug}`}>{o.name}</Link></li>)}</ul></details> : null}
            <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="truncate">{ctx.user.name}</p><p className="text-xs text-muted-foreground">{ROLE_LABELS[ctx.role]}</p></div>
              <form action={signOut}><Button variant="ghost" size="icon" aria-label="Se déconnecter"><LogOut /></Button></form></div>
          </div>
        </Nav>
      </aside>
      <div className="min-w-0">
        {ctx.org.is_demo ? <p className="bg-violet-100 px-6 py-2 text-[13px] text-violet-900">Démonstration : prospects et tarifs fictifs, sans lien avec l&apos;activité réelle de l&apos;entreprise. Aucun email n&apos;est envoyé.</p> : null}
        <main id="contenu" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
