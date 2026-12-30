"use client";
import { useRouter } from "next/navigation";
import { completeRequest } from "@/actions/public";
import { DynamicForm } from "@/components/dynamic-form";
import type { FieldDef } from "@/core/types";

export function CompleteForm({ token, fields }: { token: string; fields: FieldDef[] }) {
  const router = useRouter();
  return <DynamicForm fields={fields} steps={["Informations manquantes"]} submitLabel="Envoyer" onSubmit={async (a) => { const r = await completeRequest(token, a); if (r.ok) router.refresh(); return r; }} />;
}
