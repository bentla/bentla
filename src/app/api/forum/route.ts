import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMember } from "@/lib/access";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !(await isMember(session.user))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const posts = await prisma.forumPost.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      author: { select: { id: true, name: true, role: true } },
      _count: { select: { replies: true } },
    },
  });

  return NextResponse.json(posts);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !(await isMember(session.user))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { title, content } = await req.json();
  if (!title?.trim() || !content?.trim()) {
    return NextResponse.json({ error: "Title and content required" }, { status: 400 });
  }

  const post = await prisma.forumPost.create({
    data: { title: title.trim(), content: content.trim(), authorId: session.user.id },
    include: {
      author: { select: { id: true, name: true, role: true } },
      _count: { select: { replies: true } },
    },
  });

  return NextResponse.json(post, { status: 201 });
}
