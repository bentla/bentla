import { NextResponse } from "next/server";
import { z } from "zod";
import { signedDownload } from "@/server/files";
import { fail } from "@/server/http";
import { userClient } from "@/server/supabase";

/** La RLS décide de l'accès : un fichier d'une autre organisation n'existe pas. */
export async function GET(_: Request, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) return fail(404, "Fichier introuvable.");
  const { data } = await (await userClient()).from("attachments").select("storage_path, filename").eq("id", id).eq("status", "ready").maybeSingle();
  if (!data) return fail(404, "Fichier introuvable.");
  return NextResponse.redirect(await signedDownload(data.storage_path, data.filename));
}
