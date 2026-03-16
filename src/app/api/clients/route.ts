import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "coach") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const relations = await prisma.clientCoach.findMany({
    where: { coachId: session.user.id, status: "active" },
    include: {
      client: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar: true,
          weight: true,
          age: true,
          assignedPrograms: {
            include: { program: { select: { title: true } } },
            where: { status: "active" },
          },
          progress: { orderBy: { date: "desc" }, take: 1 },
          sessions: {
            where: { status: "scheduled", date: { gte: new Date() } },
            orderBy: { date: "asc" },
            take: 1,
          },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });

  return NextResponse.json(relations.map((r) => r.client));
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "coach") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { email } = await req.json();
  const client = await prisma.user.findUnique({ where: { email } });

  if (!client || client.role !== "client") {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const relation = await prisma.clientCoach.upsert({
    where: { coachId_clientId: { coachId: session.user.id, clientId: client.id } },
    update: { status: "active" },
    create: { coachId: session.user.id, clientId: client.id },
  });

  return NextResponse.json(relation);
}
