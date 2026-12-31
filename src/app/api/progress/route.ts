import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { areLinked } from "@/lib/access";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || session.user.id;

  if (userId !== session.user.id && !(session.user.role === "coach" && (await areLinked(session.user.id, userId)))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const progress = await prisma.progress.findMany({
    where: { userId },
    orderBy: { date: "asc" },
  });

  return NextResponse.json(progress);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { weight, note } = await req.json();

  const progress = await prisma.progress.create({
    data: { userId: session.user.id, weight, note },
  });

  return NextResponse.json(progress);
}
