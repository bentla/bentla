import Link from "next/link";
import { notFound } from "next/navigation";
import { joinOrganization, signOut } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field, Input } from "@/components/ui";
import { getUser } from "@/server/context";
import { sha256 } from "@/server/crypto";
import { adminClient } from "@/server/supabase";

export const metadata = { title: "Invitation", robots: { index: false } };
export default async function Invitation({ params }: PageProps<"/invitation/[token]">) {
  const { token } = await params;
  const { data: inv } = await adminClient().from("invitations").select("email, organizations(name)").eq("token_hash", sha256(token)).is("accepted_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!inv) notFound();
  const u = await getUser();
  if (u && u.email !== inv.email) return <AuthShell title="Autre compte connecté" description={`Cette invitation est destinée à ${inv.email}. Déconnectez-vous pour l'utiliser.`}><form action={signOut}><Submit variant="outline">Se déconnecter</Submit></form></AuthShell>;
  return (
    <AuthShell title={`Rejoindre ${inv.organizations.name}`} description={u ? undefined : `Créez votre accès pour ${inv.email}.`}>
      <ActionForm action={joinOrganization} hidden={{ token }} className="space-y-4">
        {u ? null : <><Field label="Nom et prénom"><Input name="full_name" autoComplete="name" required /></Field><Field label="Mot de passe" help="10 caractères minimum"><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field></>}
        <Submit className="w-full">Rejoindre</Submit>
      </ActionForm>
      {u ? null : <p className="mt-4 text-[13px]">Déjà un compte ? <Link className="text-primary hover:underline" href={`/connexion?next=/invitation/${token}`}>Se connecter</Link></p>}
    </AuthShell>
  );
}
