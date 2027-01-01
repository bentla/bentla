"use server";
import { z } from "zod";
import { run, UserError, uuid, type ActionState } from "@/server/action";
import { removeFiles } from "@/server/files";
import { normalizePhone } from "@/core/form";
import { must } from "@/server/supabase";

export async function updateContact(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, name: z.string().trim().max(200), email: z.union([z.email("Adresse email invalide.").toLowerCase(), z.literal("")]), phone: z.string().trim() }), "member", async (ctx, i) => {
    const phone = i.phone ? normalizePhone(i.phone) : null;
    if (i.phone && !phone) throw new UserError("Numéro de téléphone invalide.");
    must(await ctx.db.from("contacts").update({ name: i.name, email: i.email || null, phone }).eq("org_id", ctx.org.id).eq("id", i.id).is("erased_at", null).select("id").maybeSingle());
  });
}
export async function setUnsubscribed(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, value: z.enum(["on", "off"]) }), "member", async (ctx, { id, value }) => {
    must(await ctx.db.from("contacts").update({ unsubscribed_at: value === "on" ? new Date().toISOString() : null }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return value === "on" ? "Les relances sont arrêtées." : "Les relances sont de nouveau possibles.";
  });
}
export async function eraseContact(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "admin", async (ctx, { id }) => {
    must(await ctx.db.from("contacts").select("id").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    const paths = must(await ctx.db.rpc("erase_contact", { p_contact: id }));
    await removeFiles(paths);
    return "Les données personnelles ont été effacées.";
  });
}
