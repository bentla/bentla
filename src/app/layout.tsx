import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "TLA — Train Like Athlete",
  description: "La plateforme de coaching boxe de Coach Ben",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="antialiased min-h-screen" style={{ background: "#0A0A0A" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
