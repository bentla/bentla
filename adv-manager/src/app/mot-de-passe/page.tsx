import { requestReset, updatePassword } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field, Input } from "@/components/ui";
import { getUser } from "@/server/context";

export const metadata = { title: "Mot de passe" };
export default async function Password() {
  if (await getUser()) return (
    <AuthShell title="Choisir un nouveau mot de passe"><ActionForm action={updatePassword} className="space-y-4"><Field label="Nouveau mot de passe" help="10 caractères minimum"><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field><Submit className="w-full">Enregistrer</Submit></ActionForm></AuthShell>
  );
  return <AuthShell title="Mot de passe oublié" description="Indiquez votre email pour recevoir un lien de réinitialisation."><ActionForm action={requestReset} className="space-y-4"><Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field><Submit className="w-full">Envoyer le lien</Submit></ActionForm></AuthShell>;
}
