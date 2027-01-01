import { after, NextResponse } from "next/server";
import { z } from "zod";
import { byRole, validateAnswers, visibleFields } from "@/core/form";
import { analyzeText } from "@/server/ai/analyze";
import { emitEvent } from "@/server/automation";
import { parseOrg } from "@/server/context";
import { verifyToken } from "@/server/crypto";
import { addSuggestions } from "@/server/email/ingest";
import { env } from "@/server/env";
import { MAX_FILES, objectExists } from "@/server/files";
import { allow, allowIp, clientIp, fail, parseJson, readBody } from "@/server/http";
import { createRequest, loadFields } from "@/server/requests";
import { adminClient, check, must } from "@/server/supabase";

const schema = z.object({
  answers: z.record(z.string().max(60), z.unknown()),
  attachments: z.array(z.guid()).max(MAX_FILES).default([]),
  token: z.string().max(500), website: z.string().max(500).default(""), turnstile: z.string().max(3000).optional(),
  idempotency_key: z.guid(),
});

async function human(token: string | undefined, ip: string): Promise<boolean> {
  const secret = env().TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret, response: token, remoteip: ip }), signal: AbortSignal.timeout(5000) });
    return ((await res.json()) as { success: boolean }).success;
  } catch { return false; }
}

export async function POST(req: Request, { params }: RouteContext<"/api/public/forms/[key]/submissions">) {
  const { key } = await params;
  if (!(await allowIp(req.headers, "submit", 10, 3600))) return fail(429, "Trop de demandes envoyées. Réessayez dans une heure.");
  const parsed = schema.safeParse(parseJson(await readBody(req, 60_000)));
  if (!parsed.success) return fail(400, "Demande invalide.");
  const input = parsed.data;
  const db = adminClient();
  const { data: form } = await db.from("forms").select("*, organizations(*)").eq("public_key", key).eq("published", true).maybeSingle();
  if (!form) return fail(404, "Formulaire introuvable.");

  const [formId, issued] = (verifyToken("form", input.token) ?? "").split(":");
  if (formId !== form.id) return fail(409, "Le formulaire a expiré. Rechargez la page.");
  // Champ piège rempli ou envoi instantané : réponse identique à un succès pour ne rien apprendre au robot.
  if (input.website || Date.now() - Number(issued) < 2000) return NextResponse.json({ ok: true, message: form.success_message });
  if (!(await human(input.turnstile, clientIp(req.headers)))) return fail(403, "La vérification anti-robot a échoué. Réessayez.");
  if (!(await allow("submit-form", form.id, 300, 86400))) return fail(429, "Ce formulaire reçoit trop de demandes. Réessayez plus tard.");

  const org = parseOrg(form.organizations);
  const fields = await loadFields(db, org.id, form.id);
  const { answers, errors } = validateAnswers(fields, input.answers, { enforceRequired: true });
  const fileField = visibleFields(fields, answers).find((f) => f.type === "files");
  if (fileField?.required && !input.attachments.length) errors[fileField.key] = "Ajoutez au moins un fichier.";
  if (Object.keys(errors).length) return fail(422, "Certaines réponses sont à corriger.", { fields: errors });

  const { request, created } = await createRequest(db, org, { formId: form.id, source: "form", answers, idempotencyKey: input.idempotency_key });
  if (created && input.attachments.length && fileField) {
    const files = must(await db.from("attachments").select("id, storage_path").eq("org_id", org.id).eq("form_id", form.id).eq("status", "pending").is("request_id", null).in("id", input.attachments));
    for (const f of files) if (await objectExists(f.storage_path)) check(await db.from("attachments").update({ request_id: request.id, status: "ready" }).eq("id", f.id));
  }
  if (created) after(async () => {
    const description = byRole(fields, answers, "description");
    if (description && description.length > 15) {
      const a = await analyzeText({ subject: "", body: description, fields, inQuoteThread: false, useAi: org.settings.ai_enabled });
      if (a.fields.length) await addSuggestions(db, org.id, request.id, a.fields, "description");
    }
    await emitEvent(org.id, "request.created");
  });
  return NextResponse.json({ ok: true, message: form.success_message, reference: request.reference }, { status: 201 });
}
