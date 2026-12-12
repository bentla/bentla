import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { login } from "../actions";

export const metadata: Metadata = { title: "Connexion admin", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (await isAdmin()) redirect("/admin");
  const { erreur } = await searchParams;
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-3xl font-semibold">Espace admin</h1>
      <form action={login} className="mt-6 space-y-4">
        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" className="input"
            aria-invalid={!!erreur} aria-describedby={erreur ? "err" : undefined} />
          {erreur && (
            <p id="err" role="alert" className="text-sm text-danger">
              {erreur === "trop" ? "Trop de tentatives. Réessayez dans 15 minutes." : "Mot de passe incorrect."}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-primary w-full">Se connecter</button>
      </form>
    </div>
  );
}
