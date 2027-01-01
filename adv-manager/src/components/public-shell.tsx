import type { ReactNode } from "react";
export function PublicShell({ org, demo, children }: { org: string; demo?: boolean; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <p className="mb-4 font-medium">{org}</p>
      {demo ? <p className="mb-4 rounded-md bg-violet-100 px-4 py-2.5 text-sm text-violet-900">Démonstration : données et tarifs fictifs.</p> : null}
      <div className="rounded-lg border bg-card p-5 sm:p-8">{children}</div>
    </main>
  );
}
