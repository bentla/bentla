import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { join } from "path";
import { Readable } from "stream";
import { prisma } from "@/lib/prisma";
import { uploadDir, videoTypes } from "@/lib/paths";

export async function GET(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name } = await params;
  const notFound = NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!/^[a-z0-9]+-[a-f0-9-]+\.(mp4|mov|webm|avi)$/.test(name)) return notFound;

  const me = session.user.id;
  if (!name.startsWith(`${me}-`)) {
    const shared = await prisma.message.findFirst({
      where: { videoUrl: `/api/files/${name}`, OR: [{ senderId: me }, { receiverId: me }] },
    });
    if (!shared) return notFound;
  }

  const path = join(uploadDir, name);
  const info = await stat(path).catch(() => null);
  if (!info) return notFound;

  const type = Object.keys(videoTypes).find((t) => name.endsWith(videoTypes[t]))!;
  const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" };

  // Range requests are needed to seek, and by Safari to play at all
  let start = 0;
  let end = info.size - 1;
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else {
      start = Math.max(info.size - Number(range[2]), 0);
    }
    if (start > end) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }
  headers["Content-Length"] = String(end - start + 1);

  const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
  return new NextResponse(stream, { status: headers["Content-Range"] ? 206 : 200, headers });
}
