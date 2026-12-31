import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";
import { uploadDir, videoTypes } from "@/lib/paths";
import { isMember } from "@/lib/access";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !(await isMember(session.user))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const file = (await req.formData()).get("file") as File | null;
  if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });

  // The extension comes from the type, never from the user's file name
  const ext = videoTypes[file.type];
  if (!ext) return NextResponse.json({ error: "Format non supporté. Utilise MP4, MOV ou WebM." }, { status: 400 });
  if (file.size > 200 * 1024 * 1024) return NextResponse.json({ error: "Vidéo trop grande (max 200MB)" }, { status: 400 });

  const filename = `${session.user.id}-${randomUUID()}.${ext}`;
  await mkdir(uploadDir, { recursive: true });
  await writeFile(join(uploadDir, filename), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({ url: `/api/files/${filename}` });
}
