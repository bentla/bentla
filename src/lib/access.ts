import { prisma } from "./prisma";

export async function areLinked(a: string, b: string) {
  const link = await prisma.clientCoach.findFirst({
    where: { status: "active", OR: [{ coachId: a, clientId: b }, { coachId: b, clientId: a }] },
  });
  return !!link;
}

export async function isMember(user: { id: string; role: string }) {
  if (user.role === "coach") return true;
  return !!(await prisma.clientCoach.findFirst({ where: { clientId: user.id, status: "active" } }));
}
