import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || session.user.id;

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
