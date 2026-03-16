import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.role === "coach") {
    const [clientCount, programCount, messageCount, upcomingSessions] = await Promise.all([
      prisma.clientCoach.count({ where: { coachId: session.user.id, status: "active" } }),
      prisma.program.count({ where: { coachId: session.user.id } }),
      prisma.message.count({ where: { receiverId: session.user.id, read: false } }),
      prisma.session.findMany({
        where: {
          userId: session.user.id,
          date: { gte: new Date() },
          status: "scheduled",
        },
        orderBy: { date: "asc" },
        take: 5,
      }),
    ]);

    const recentClients = await prisma.clientCoach.findMany({
      where: { coachId: session.user.id },
      include: { client: { select: { id: true, name: true, email: true, avatar: true, createdAt: true } } },
      orderBy: { joinedAt: "desc" },
      take: 5,
    });

    return NextResponse.json({
      stats: { clientCount, programCount, messageCount },
      upcomingSessions,
      recentClients: recentClients.map((r) => r.client),
    });
  } else {
    const [assignments, unreadMessages, upcomingSessions, progress] = await Promise.all([
      prisma.programAssignment.findMany({
        where: { clientId: session.user.id, status: "active" },
        include: { program: { select: { title: true, category: true, duration: true, coach: { select: { name: true } } } } },
      }),
      prisma.message.count({ where: { receiverId: session.user.id, read: false } }),
      prisma.session.findMany({
        where: {
          userId: session.user.id,
          date: { gte: new Date() },
          status: "scheduled",
        },
        orderBy: { date: "asc" },
        take: 3,
      }),
      prisma.progress.findMany({
        where: { userId: session.user.id },
        orderBy: { date: "desc" },
        take: 7,
      }),
    ]);

    return NextResponse.json({ assignments, unreadMessages, upcomingSessions, progress });
  }
}
