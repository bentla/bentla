import "server-only";
import { adminClient, check, must, type Db } from "./supabase";

export const MAX_FILES = 5;
export const MAX_BYTES = 10 * 1024 * 1024;
export const MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};
const BUCKET = "attachments";
export const cleanName = (s: string) => s.normalize("NFC").replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_").trim().slice(0, 150) || "document";

/** Le nom fourni n'entre jamais dans le chemin de stockage. */
export const newPath = (orgId: string, mime: string) => `${orgId}/${crypto.randomUUID()}.${MIME_TYPES[mime]}`;

export async function signedUpload(path: string) {
  return must(await adminClient().storage.from(BUCKET).createSignedUploadUrl(path)).signedUrl;
}
export async function objectExists(path: string): Promise<boolean> {
  const { data } = await adminClient().storage.from(BUCKET).info(path);
  return Boolean(data);
}
export async function upload(path: string, data: Buffer, mime: string) {
  check(await adminClient().storage.from(BUCKET).upload(path, data, { contentType: mime }));
}
export async function download(path: string): Promise<Buffer> {
  return Buffer.from(await must(await adminClient().storage.from(BUCKET).download(path)).arrayBuffer());
}
/** Toujours en téléchargement : un fichier reçu n'est jamais affiché dans l'origine de l'application. */
export async function signedDownload(path: string, filename: string) {
  return must(await adminClient().storage.from(BUCKET).createSignedUrl(path, 60, { download: filename })).signedUrl;
}
export async function removeFiles(paths: string[]) {
  if (paths.length) check(await adminClient().storage.from(BUCKET).remove(paths));
}
/** Supprime les fichiers téléversés dont la demande n'a jamais été envoyée. */
export async function purgePending(db: Db) {
  const { data } = await db.from("attachments").select("id, storage_path").eq("status", "pending").lt("created_at", new Date(Date.now() - 864e5).toISOString()).limit(200);
  if (!data?.length) return 0;
  await removeFiles(data.map((d) => d.storage_path));
  check(await db.from("attachments").delete().in("id", data.map((d) => d.id)));
  return data.length;
}
