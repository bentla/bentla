import Link from "next/link";
import { signUp } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field, Input } from "@/components/ui";
import { env } from "@/server/env";

export const metadata = { title: "Créer un compte" };
export default async function SignUp() {
  if (!env().SIGNUP_ENABLED) return <AuthShell title="Création de compte" description="Les comptes sont créés sur invitation. Demandez à un responsable de votre entreprise de vous inviter."><Link className="text-primary hover:underline" href="/connexion">Se connecter</Link></AuthShell>;
  return (
    <AuthShell title="Créer un compte">
      <ActionForm action={signUp} className="space-y-4">
        <Field label="Nom et prénom"><Input name="full_name" autoComplete="name" required /></Field>
        <Field label="Email professionnel"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Mot de passe" help="10 caractères minimum"><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <Submit className="w-full">Créer mon compte</Submit>
      </ActionForm>
    </AuthShell>
  );
}
export const dynamic = "force-dynamic";
