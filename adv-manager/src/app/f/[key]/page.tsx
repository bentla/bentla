import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { signToken } from "@/server/crypto";
import { env } from "@/server/env";
import { loadFields } from "@/server/requests";
import { adminClient } from "@/server/supabase";
import { PublicForm } from "./public-form";

/** Date d'affichage signée : distingue un visiteur d'un envoi automatique instantané. */
const formToken = (id: string) => signToken("form", `${id}:${Date.now()}`, 48 * 3600);

async function load(key: string) {
  const { data } = await adminClient().from("forms").select("*, organizations(name, is_demo)").eq("public_key", key).eq("published", true).maybeSingle();
  return data ?? notFound();
}
export async function generateMetadata({ params }: PageProps<"/f/[key]">): Promise<Metadata> {
  const f = await load((await params).key);
  return { title: `${f.title} — ${f.organizations.name}` };
}
export default async function FormPage({ params, searchParams }: PageProps<"/f/[key]">) {
  await connection();
  const [{ key }, { embed }] = await Promise.all([params, searchParams]);
  const form = await load(key);
  const fields = await loadFields(adminClient(), form.org_id, form.id);
  const body = (
    <>
      {form.organizations.is_demo ? <p className="mb-5 rounded-md bg-violet-100 px-4 py-2.5 text-sm text-violet-900">Démonstration : aucune demande réelle n&apos;est transmise et aucun email n&apos;est envoyé.</p> : null}
      <h1 className="text-2xl font-semibold text-balance">{form.title}</h1>
      {form.intro ? <p className="mt-1.5 mb-7 text-muted-foreground">{form.intro}</p> : null}
      <PublicForm formKey={key} token={formToken(form.id)} fields={fields} steps={form.steps} accent={form.accent_color} privacy={form.privacy_notice} siteKey={env().TURNSTILE_SITE_KEY} />
    </>
  );
  if (embed) return <main className="bg-card p-4">{body}</main>;
  return <main className="mx-auto max-w-2xl px-4 py-8 sm:py-14"><p className="mb-4 font-medium">{form.organizations.name}</p><div className="rounded-lg border bg-card p-5 sm:p-8">{body}</div></main>;
}
