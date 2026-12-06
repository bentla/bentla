import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: { default: `${s.business_name} — Réservation en ligne`, template: `%s · ${s.business_name}` },
    description: s.tagline,
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  return (
    <html lang="fr">
      <body className="min-h-dvh flex flex-col">
        <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Aller au contenu
        </a>
        <header className="border-b border-line bg-surface/80 backdrop-blur sticky top-0 z-40">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="font-serif text-xl font-semibold">{s.business_name}</Link>
            <Link href="/reserver" className="btn btn-primary">Réserver</Link>
          </div>
        </header>
        <main id="contenu" className="flex-1">{children}</main>
        <footer className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted">
            <p>© {new Date().getFullYear()} {s.legal_name || s.business_name}</p>
            <nav className="flex gap-4" aria-label="Pied de page">
              <Link href="/mentions-legales" className="underline underline-offset-4 py-2">Mentions légales</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
