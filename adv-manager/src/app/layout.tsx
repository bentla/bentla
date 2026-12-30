import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: { default: "ADV Manager", template: "%s — ADV Manager" }, description: "Collecte, qualification et suivi des demandes de devis." };
export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="fr"><body>{children}</body></html>;
}
