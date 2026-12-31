import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { areLinked } from "@/lib/access";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const withUserId = searchParams.get("with");

  if (!withUserId) {
    // Get all conversations
    const sent = await prisma.message.findMany({
      where: { senderId: session.user.id },
      include: { receiver: { select: { id: true, name: true, avatar: true, role: true } } },
      orderBy: { createdAt: "desc" },
    });
    const received = await prisma.message.findMany({
      where: { receiverId: session.user.id },
      include: { sender: { select: { id: true, name: true, avatar: true, role: true } } },
      orderBy: { createdAt: "desc" },
    });

    // Deduplicate by conversation partner
    const conversationMap = new Map<string, { user: { id: string; name: string; avatar: string | null; role: string }; lastMessage: string; lastDate: Date; unread: number }>();

    for (const m of sent) {
      const key = m.receiver.id;
      if (!conversationMap.has(key) || m.createdAt > conversationMap.get(key)!.lastDate) {
        conversationMap.set(key, { user: m.receiver, lastMessage: m.content, lastDate: m.createdAt, unread: 0 });
      }
    }

    for (const m of received) {
      const key = m.sender.id;
      const existing = conversationMap.get(key);
      const newer = !existing || m.createdAt > existing.lastDate;
      conversationMap.set(key, {
        user: m.sender,
        lastMessage: newer ? m.content : existing.lastMessage,
        lastDate: newer ? m.createdAt : existing.lastDate,
        unread: (existing?.unread || 0) + (m.read ? 0 : 1),
      });
    }

    // Linked contacts appear even before the first message
    const person = { select: { id: true, name: true, avatar: true, role: true } };
    const links = await prisma.clientCoach.findMany({
      where: { status: "active", OR: [{ coachId: session.user.id }, { clientId: session.user.id }] },
      include: { coach: person, client: person },
    });
    for (const link of links) {
      const other = link.coachId === session.user.id ? link.client : link.coach;
      if (!conversationMap.has(other.id)) {
        conversationMap.set(other.id, { user: other, lastMessage: "", lastDate: link.joinedAt, unread: 0 });
      }
    }

    return NextResponse.json(Array.from(conversationMap.values()).sort((a, b) => b.lastDate.getTime() - a.lastDate.getTime()));
  }

  // Get conversation with specific user
  const messages = await prisma.message.findMany({
    where: {
      OR: [
        { senderId: session.user.id, receiverId: withUserId },
        { senderId: withUserId, receiverId: session.user.id },
      ],
    },
    include: {
      sender: { select: { id: true, name: true, avatar: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // Mark as read
  await prisma.message.updateMany({
    where: { senderId: withUserId, receiverId: session.user.id, read: false },
    data: { read: true },
  });

  return NextResponse.json(messages);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { receiverId, content, videoUrl } = await req.json();

  if (typeof receiverId !== "string" || !(await areLinked(session.user.id, receiverId))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  if (typeof content !== "string" || (!content.trim() && !videoUrl)) {
    return NextResponse.json({ error: "Message vide" }, { status: 400 });
  }
  if (videoUrl && !String(videoUrl).startsWith(`/api/files/${session.user.id}-`)) {
    return NextResponse.json({ error: "Vidéo invalide" }, { status: 400 });
  }

  const message = await prisma.message.create({
    data: { senderId: session.user.id, receiverId, content, videoUrl: videoUrl || null },
    include: { sender: { select: { id: true, name: true, avatar: true } } },
  });

  return NextResponse.json(message);
}
