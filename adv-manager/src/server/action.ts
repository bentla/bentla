import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { atLeast, getContext, type Context, type Role } from "./context";
import { DbError } from "./supabase";
import { UserError } from "./errors";

export { UserError };

export interface ActionState { ok?: boolean; message?: string; error?: string; data?: string }


/** Messages lisibles. Les erreurs techniques sont journalisées et jamais montrées. */
export function toMessage(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Saisie invalide.";
  if (e instanceof DbError) {
    if (e.code === "P0001" || (e.code === "42501" && !/row-level|permission|forbidden/i.test(e.message))) return e.message;
    if (e.code === "42501") return "Vous n'avez pas les droits nécessaires.";
    if (e.code === "23505") return "Cet élément existe déjà.";
    if (e.code === "23P01") return "Ce créneau chevauche un autre rendez-vous.";
    if (e.code === "PGRST116") return "Élément introuvable.";
  }
  console.error(e);
  return "Une erreur est survenue. Réessayez dans un instant.";
}

/** Enveloppe commune : session, rôle, validation Zod, rafraîchissement de l'interface. */
export async function run<S extends z.ZodType>(form: FormData, schema: S, min: Role, fn: (ctx: Context, input: z.output<S>) => Promise<string | ActionState | void>): Promise<ActionState> {
  try {
    const slug = z.string().min(1).parse(form.get("org"));
    const ctx = await getContext(slug);
    if (!atLeast(ctx.role, min)) return { error: "Vous n'avez pas les droits nécessaires." };
    const input = schema.parse(Object.fromEntries([...form.entries()].filter(([k]) => !k.startsWith("$"))));
    const res = await fn(ctx, input);
    revalidatePath(`/app/${slug}`, "layout");
    return typeof res === "object" && res ? res : { ok: true, message: res ?? "Enregistré." };
  } catch (e) {
    unstable_rethrow(e);
    return { error: toMessage(e) };
  }
}
/** Champ de formulaire contenant du JSON. */
export const json = <S extends z.ZodType>(schema: S) => z.string().transform((s, ctx) => {
  try { return JSON.parse(s) as unknown; } catch { ctx.addIssue({ code: "custom", message: "Format invalide." }); return z.NEVER; }
}).pipe(schema);
export const uuid = z.guid("Identifiant invalide.");
export const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());
/** Montant saisi en euros, stocké en centimes. */
export const euros = z.string().transform((s, ctx) => {
  const n = Number(s.replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 1e8) { ctx.addIssue({ code: "custom", message: "Montant invalide." }); return z.NEVER; }
  return Math.round(n * 100);
});
export const decimal = z.string().transform((s, ctx) => {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  if (s.trim() === "" || !Number.isFinite(n)) { ctx.addIssue({ code: "custom", message: "Nombre invalide." }); return z.NEVER; }
  return n;
});
