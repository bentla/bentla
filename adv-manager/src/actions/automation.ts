"use server";
import { z } from "zod";
import { WORKFLOW_INFO, type WorkflowKey } from "@/core/workflows";
import { checkbox, run, UserError, uuid, type ActionState } from "@/server/action";
import { tick } from "@/server/automation";
import { emailIsLive } from "@/server/email/send";
import { adminClient, must } from "@/server/supabase";

const int = z.coerce.number("Nombre invalide.").int("Nombre entier attendu.");
export async function saveWorkflow(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, delay_hours: int.min(0).max(8760), repeat_hours: int.min(1).max(8760).optional(), max_attempts: int.min(1).max(10).optional(), approval_required: checkbox }), "admin", async (ctx, { id, ...patch }) => {
    must(await ctx.db.from("workflows").update(patch).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return "Réglages enregistrés. Ils s'appliquent aux prochaines planifications.";
  });
}
export async function setWorkflowState(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, state: z.enum(["off", "simulation", "live"]), confirm: checkbox }), "admin", async (ctx, { id, state, confirm }) => {
    const w = must(await ctx.db.from("workflows").select("key").eq("org_id", ctx.org.id).eq("id", id).maybeSingle());
    if (state === "live") {
      if (ctx.org.is_demo) throw new UserError("La démonstration n'envoie jamais d'email réel.");
      if (!emailIsLive()) throw new UserError("Aucun service d'envoi n'est configuré. Voir Intégrations.");
      if (!confirm) throw new UserError("Cochez la case de confirmation pour activer les envois réels.");
      if (WORKFLOW_INFO[w.key as WorkflowKey].internal && !ctx.org.settings.notification_email) throw new UserError("Renseignez d'abord l'email d'alerte dans les paramètres.");
    }
    must(await ctx.db.from("workflows").update(state === "off" ? { enabled: false } : { enabled: true, mode: state }).eq("org_id", ctx.org.id).eq("id", id).select("id").maybeSingle());
    return state === "off" ? "Automatisation désactivée." : state === "live" ? "Automatisation activée : les prochains emails seront réellement envoyés." : "Simulation activée : aucun email ne partira.";
  });
}
export async function decideRun(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid, decision: z.enum(["approve", "cancel"]) }), "member", async (ctx, { id, decision }) => {
    const db = adminClient();
    const patch = decision === "approve" ? { status: "scheduled", approved: true, scheduled_for: new Date().toISOString() } : { status: "cancelled", stop_reason: `Écarté par ${ctx.user.name}` };
    must(await db.from("workflow_runs").update(patch).eq("org_id", ctx.org.id).eq("id", id).in("status", decision === "approve" ? ["awaiting_approval"] : ["awaiting_approval", "scheduled"]).select("id").maybeSingle());
    if (decision === "cancel") return "Envoi écarté.";
    const res = (await tick(ctx.org.id)).results.find((r) => r.id === id);
    return res ? { sent: "Email envoyé.", simulated: "Email simulé, visible dans Communications.", cancelled: `Envoi arrêté : ${res.detail}.`, failed: `Échec : ${res.detail}` }[res.status] ?? "Envoi programmé." : "Envoi programmé.";
  });
}
export async function runNow(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({}), "admin", async (ctx) => {
    const { planned, results } = await tick(ctx.org.id);
    const n = (s: string) => results.filter((r) => r.status === s).length;
    return `${planned} exécution(s) planifiée(s), ${n("sent")} envoyée(s), ${n("simulated")} simulée(s), ${n("awaiting_approval")} à valider, ${n("cancelled")} arrêtée(s), ${n("failed")} en échec.`;
  });
}
/** Démonstration : avance l'échéance pour montrer une relance sans attendre plusieurs jours. */
export async function fastForward(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, z.object({ id: uuid }), "member", async (ctx, { id }) => {
    if (!ctx.org.is_demo) throw new UserError("Cette fonction est réservée à la démonstration.");
    must(await adminClient().from("workflow_runs").update({ scheduled_for: new Date().toISOString() }).eq("org_id", ctx.org.id).eq("id", id).eq("status", "scheduled").select("id").maybeSingle());
    const res = (await tick(ctx.org.id)).results.find((r) => r.id === id);
    return res?.status === "cancelled" ? `Arrêtée automatiquement : ${res.detail}.` : res?.status === "awaiting_approval" ? "Échéance atteinte : l'envoi attend votre validation." : "Échéance atteinte, email simulé.";
  });
}
