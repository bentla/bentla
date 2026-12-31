import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { areLinked } from "@/lib/access";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "coach") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { programId, clientId } = await req.json();

  const owned = await prisma.program.findFirst({ where: { id: programId, coachId: session.user.id } });
  if (!owned || !(await areLinked(session.user.id, clientId))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const assignment = await prisma.programAssignment.upsert({
    where: { programId_clientId: { programId, clientId } },
    update: { status: "active", startDate: new Date() },
    create: { programId, clientId },
  });

  return NextResponse.json(assignment);
}
