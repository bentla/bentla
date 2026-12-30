import Link from "next/link";
import { openDemo, signIn } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field, Input, Notice } from "@/components/ui";
import { env } from "@/server/env";

export const metadata = { title: "Connexion" };
export default async function Login({ searchParams }: PageProps<"/connexion">) {
  const q = await searchParams;
  const e = env();
  return (
    <AuthShell title="Connexion">
      {q.lien ? <Notice tone="amber" className="mb-4">Ce lien a expiré. Demandez-en un nouveau.</Notice> : null}
      {q.demo ? <Notice tone="amber" className="mb-4">La démonstration est indisponible pour le moment.</Notice> : null}
      <ActionForm action={signIn} hidden={{ next: typeof q.next === "string" ? q.next : null }} className="space-y-4">
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Mot de passe"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <Submit className="w-full">Se connecter</Submit>
      </ActionForm>
      <div className="mt-4 flex justify-between text-[13px]"><Link className="text-primary hover:underline" href="/mot-de-passe">Mot de passe oublié</Link>{e.SIGNUP_ENABLED ? <Link className="text-primary hover:underline" href="/inscription">Créer un compte</Link> : null}</div>
      {e.DEMO_LOGIN_EMAIL && e.DEMO_LOGIN_PASSWORD ? <form action={openDemo} className="mt-5 border-t pt-5"><Submit variant="outline" className="w-full">Ouvrir la démonstration</Submit></form> : null}
    </AuthShell>
  );
}
