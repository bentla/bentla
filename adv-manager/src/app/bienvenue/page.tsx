import { redirect } from "next/navigation";
import { createOrganization } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field, Input, Select } from "@/components/ui";
import { SECTORS } from "@/sectors";
import { getUser } from "@/server/context";

export const metadata = { title: "Créer votre espace" };
export default async function Welcome() {
  if (!(await getUser())) redirect("/connexion");
  return (
    <AuthShell title="Créer l'espace de votre entreprise" description="Nous préparons un formulaire et des modèles adaptés à votre secteur. Tout reste modifiable.">
      <ActionForm action={createOrganization} className="space-y-4">
        <Field label="Nom de l'entreprise"><Input name="name" required minLength={2} maxLength={120} /></Field>
        <Field label="Secteur"><Select name="sector" required defaultValue=""><option value="" disabled>Choisir…</option>{Object.entries(SECTORS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</Select></Field>
        <Submit className="w-full">Créer mon espace</Submit>
      </ActionForm>
    </AuthShell>
  );
}
