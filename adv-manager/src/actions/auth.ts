"use server";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { SECTORS } from "@/sectors";
import { toMessage, UserError, type ActionState } from "@/server/action";
import { getUser } from "@/server/context";
import { sha256 } from "@/server/crypto";
import { env } from "@/server/env";
import { allow, allowIp } from "@/server/http";
import { adminClient, check, must, userClient } from "@/server/supabase";

const email = z.email("Adresse email invalide.").trim().toLowerCase();
const password = z.string().min(10, "Le mot de passe doit contenir au moins 10 caractères.").max(72);
const limited = async (scope: string) => !(await allowIp(await headers(), scope, 20, 900));
const BUSY = { error: "Trop de tentatives. Réessayez dans quelques minutes." };

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const input = z.object({ email, password: z.string().min(1).max(200) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Email ou mot de passe incorrect." };
  if (await limited("login") || !(await allow("login-email", sha256(input.data.email), 10, 900))) return BUSY;
  const { error } = await (await userClient()).auth.signInWithPassword(input.data);
  if (error) return { error: error.code === "email_not_confirmed" ? "Confirmez d'abord votre adresse avec le lien reçu par email." : "Email ou mot de passe incorrect." };
  const next = String(form.get("next") ?? "");
  redirect(/^\/invitation\/[\w-]+$/.test(next) ? next : "/");
}

export async function openDemo(): Promise<void> {
  const { DEMO_LOGIN_EMAIL, DEMO_LOGIN_PASSWORD } = env();
  if (DEMO_LOGIN_EMAIL && DEMO_LOGIN_PASSWORD && !(await limited("demo"))) {
    const { error } = await (await userClient()).auth.signInWithPassword({ email: DEMO_LOGIN_EMAIL, password: DEMO_LOGIN_PASSWORD });
    if (!error) redirect("/");
  }
  redirect("/connexion?demo=indisponible");
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  if (!env().SIGNUP_ENABLED) return { error: "La création de compte se fait sur invitation." };
  if (await limited("signup")) return BUSY;
  const input = z.object({ email, password, full_name: z.string().trim().min(2, "Indiquez votre nom.").max(120) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0].message };
  const { data, error } = await (await userClient()).auth.signUp({ email: input.data.email, password: input.data.password, options: { data: { full_name: input.data.full_name }, emailRedirectTo: `${env().APP_URL}/auth/callback` } });
  if (error) return { error: "Le compte n'a pas pu être créé. Vérifiez l'adresse et le mot de passe." };
  if (data.session) redirect("/bienvenue");
  return { ok: true, message: "Consultez votre boîte email pour confirmer votre adresse." };
}

export async function signOut(): Promise<void> {
  await (await userClient()).auth.signOut();
  redirect("/connexion");
}

export async function requestReset(_: ActionState, form: FormData): Promise<ActionState> {
  if (await limited("reset")) return BUSY;
  const e = email.safeParse(form.get("email"));
  if (e.success) await (await userClient()).auth.resetPasswordForEmail(e.data, { redirectTo: `${env().APP_URL}/auth/callback?next=/mot-de-passe` });
  return { ok: true, message: "Si un compte existe pour cette adresse, un lien vient d'être envoyé." };
}
export async function updatePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const u = await getUser();
  if (!u) return { error: "Le lien a expiré. Demandez-en un nouveau." };
  if (u.email === env().DEMO_LOGIN_EMAIL) return { error: "Le mot de passe du compte de démonstration ne peut pas être modifié." };
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  const { error } = await u.db.auth.updateUser({ password: p.data });
  if (error) return { error: "Choisissez un mot de passe différent et plus long." };
  redirect("/");
}

export async function createOrganization(_: ActionState, form: FormData): Promise<ActionState> {
  let slug: string;
  try {
    const u = await getUser();
    if (!u) redirect("/connexion");
    const input = z.object({ name: z.string().trim().min(2, "Indiquez le nom de l'entreprise.").max(120), sector: z.string().refine((s) => s in SECTORS, "Choisissez un secteur.") }).parse(Object.fromEntries(form));
    const base = input.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 45) || "entreprise";
    slug = `${base}-${crypto.randomUUID().slice(0, 4)}`;
    const template = structuredClone(SECTORS[input.sector].template);
    template.settings = { notification_email: u.email, reply_to: u.email, legal_name: input.name };
    check(await u.db.rpc("provision_organization", { p_name: input.name, p_slug: slug, p_template: template as never }));
  } catch (e) { unstable_rethrow(e); return { error: toMessage(e) }; }
  redirect(`/app/${slug}`);
}

/** L'invité crée son compte ou rejoint avec un compte existant. Le jeton, reçu par email, prouve l'accès à l'adresse. */
export async function joinOrganization(_: ActionState, form: FormData): Promise<ActionState> {
  if (await limited("invite")) return BUSY;
  let slug: string;
  try {
    const hash = sha256(String(form.get("token")));
    const db = await userClient();
    if (!(await db.auth.getUser()).data.user) {
      const inv = must(await adminClient().from("invitations").select("email").eq("token_hash", hash).is("accepted_at", null).gt("expires_at", new Date().toISOString()).maybeSingle());
      const input = z.object({ password, full_name: z.string().trim().min(2, "Indiquez votre nom.").max(120) }).parse(Object.fromEntries(form));
      const created = await adminClient().auth.admin.createUser({ email: inv.email, password: input.password, email_confirm: true, user_metadata: { full_name: input.full_name } });
      if (created.error) throw new UserError("Un compte existe déjà pour cette adresse. Connectez-vous, puis rouvrez l'invitation.");
      const login = await db.auth.signInWithPassword({ email: inv.email, password: input.password });
      if (login.error) throw new UserError("Votre compte est créé. Connectez-vous, puis rouvrez l'invitation.");
    }
    slug = must(await db.rpc("accept_invitation", { p_token_hash: hash }));
  } catch (e) { return { error: toMessage(e) }; }
  redirect(`/app/${slug}`);
}
