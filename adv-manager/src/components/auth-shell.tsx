import type { ReactNode } from "react";
export function AuthShell({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-12">
      <p className="mb-6 font-semibold">ADV Manager</p>
      <div className="rounded-lg border bg-card p-6"><h1 className="text-lg font-semibold">{title}</h1>{description ? <p className="mt-1 text-muted-foreground">{description}</p> : null}<div className="mt-5">{children}</div></div>
    </main>
  );
}
