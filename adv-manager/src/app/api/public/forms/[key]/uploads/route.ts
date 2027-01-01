import { NextResponse } from "next/server";
import { z } from "zod";
import { cleanName, MAX_BYTES, MIME_TYPES, newPath, signedUpload } from "@/server/files";
import { allow, allowIp, fail, parseJson, readBody } from "@/server/http";
import { adminClient, check } from "@/server/supabase";

const schema = z.object({ filename: z.string().min(1).max(300), mime: z.string().refine((m) => m in MIME_TYPES), size: z.number().int().positive().max(MAX_BYTES) });

/** Délivre une URL de téléversement à usage unique. Le fichier va directement au stockage, sans transiter par l'application. */
export async function POST(req: Request, { params }: RouteContext<"/api/public/forms/[key]/uploads">) {
  const { key } = await params;
  if (!(await allowIp(req.headers, "upload", 30, 3600))) return fail(429, "Trop de fichiers envoyés. Réessayez plus tard.");
  const body = schema.safeParse(parseJson(await readBody(req, 5_000)));
  if (!body.success) return fail(400, "Fichier refusé : 10 Mo maximum, formats JPG, PNG, WebP, HEIC, PDF, Word ou Excel.");
  const db = adminClient();
  const { data: form } = await db.from("forms").select("id, org_id").eq("public_key", key).eq("published", true).maybeSingle();
  if (!form) return fail(404, "Formulaire introuvable.");
  if (!(await allow("upload-form", form.id, 500, 86400))) return fail(429, "Limite quotidienne atteinte.");
  const path = newPath(form.org_id, body.data.mime);
  const id = crypto.randomUUID();
  check(await db.from("attachments").insert({ id, org_id: form.org_id, form_id: form.id, storage_path: path, filename: cleanName(body.data.filename), mime_type: body.data.mime, size_bytes: body.data.size }));
  return NextResponse.json({ id, url: await signedUpload(path) });
}
