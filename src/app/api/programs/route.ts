import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.role === "coach") {
    const programs = await prisma.program.findMany({
      where: { coachId: session.user.id },
      include: {
        videos: { orderBy: [{ week: "asc" }, { order: "asc" }] },
        assignments: { include: { client: { select: { id: true, name: true, avatar: true } } } },
        _count: { select: { videos: true, assignments: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(programs);
  } else {
    const assignments = await prisma.programAssignment.findMany({
      where: { clientId: session.user.id },
      include: {
        program: {
          include: {
            videos: { orderBy: [{ week: "asc" }, { order: "asc" }] },
            coach: { select: { id: true, name: true, avatar: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(assignments);
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "coach") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { title, description, level, category, duration, coverImage, videos } = await req.json();

  const program = await prisma.program.create({
    data: {
      title,
      description,
      level: level || "beginner",
      category: category || "technique",
      duration: duration || 4,
      coverImage,
      coachId: session.user.id,
      videos: {
        create: (videos || []).map(
          (v: { title: string; url: string; description?: string; week?: number; day?: number; order?: number; duration?: number }, i: number) => ({
            title: v.title,
            url: v.url,
            description: v.description,
            week: v.week || 1,
            day: v.day || 1,
            order: i,
            duration: v.duration,
          })
        ),
      },
    },
    include: { videos: true },
  });

  return NextResponse.json(program);
}
