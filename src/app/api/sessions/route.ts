import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sessions = await prisma.session.findMany({
    where: { userId: session.user.id },
    orderBy: { date: "asc" },
  });

  return NextResponse.json(sessions);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { title, date, duration, type, notes, clientId } = await req.json();

  const userId = session.user.role === "coach" && clientId ? clientId : session.user.id;

  const newSession = await prisma.session.create({
    data: { userId, title, date: new Date(date), duration, type: type || "training", notes },
  });

  return NextResponse.json(newSession);
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, status, notes } = await req.json();

  const updated = await prisma.session.update({
    where: { id },
    data: { status, notes },
  });

  return NextResponse.json(updated);
}
