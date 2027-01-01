"use client";
import { useRouter } from "next/navigation";
import { saveAnswers } from "@/actions/requests";
import { DynamicForm } from "@/components/dynamic-form";
import type { Answers, FieldDef } from "@/core/types";

export function AnswersEditor({ org, requestId, fields, initial }: { org: string; requestId?: string; fields: FieldDef[]; initial?: Answers }) {
  const router = useRouter();
  // En interne, tout tient sur une page : l'assistant saisit pendant un appel.
  const flat = fields.map((f) => ({ ...f, step: 0 }));
  return <DynamicForm key={JSON.stringify(initial)} fields={flat} steps={["Réponses"]} initial={initial} enforceRequired={false} submitLabel="Enregistrer" onSubmit={async (a) => {
    const r = await saveAnswers(org, requestId ?? null, a);
    if (r.ok) { if (requestId) router.refresh(); else router.push(`/app/${org}/demandes/${r.id}`); }
    return r;
  }} />;
}
