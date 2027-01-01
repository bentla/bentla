/* eslint-disable @typescript-eslint/no-require-imports */
import { pathToFileURL } from "url";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import library from "./data/library.json";
import { dbPath } from "../src/lib/paths";

const { PrismaLibSql } = require("@prisma/adapter-libsql");

const adapter = new PrismaLibSql({ url: pathToFileURL(dbPath).href });
const prisma = new PrismaClient({ adapter });

async function importLibrary(coachId: string) {
  const programs = [];
  for (const { videos, ...data } of library) {
    const existing = await prisma.program.findFirst({ where: { coachId, title: data.title } });
    programs.push(existing ?? (await prisma.program.create({ data: { ...data, coachId, videos: { create: videos } } })));
  }
  return programs;
}

async function main() {
  console.log("Seeding database...");

  // With COACH_EMAIL set, create the real coach account and no demo data
  const realEmail = process.env.COACH_EMAIL;
  const password = realEmail ? process.env.COACH_PASSWORD : "demo123";
  if (!password || (realEmail && password.length < 8)) {
    throw new Error("COACH_PASSWORD (8 caractères minimum) est requis");
  }
  if (!realEmail && process.env.NODE_ENV === "production") {
    throw new Error("En production, définir COACH_EMAIL et COACH_PASSWORD");
  }

  // Never re-import on restart: the coach may have edited or removed modules
  if (realEmail && (await prisma.user.count({ where: { role: "coach" } }))) return;

  const coach = await prisma.user.upsert({
    where: { email: realEmail || "coach@demo.com" },
    update: {},
    create: {
      email: realEmail || "coach@demo.com",
      name: "Coach Ben",
      password: await bcrypt.hash(password, 10),
      role: "coach",
    },
  });

  const modules = await importLibrary(coach.id);
  if (realEmail) {
    console.log(`Compte coach prêt : ${realEmail}, ${modules.length} modules`);
    return;
  }

  const athletePassword = await bcrypt.hash("demo123", 10);
  const athlete = await prisma.user.upsert({
    where: { email: "athlete@demo.com" },
    update: {},
    create: {
      email: "athlete@demo.com",
      name: "Alex Martin",
      password: athletePassword,
      role: "client",
      weight: 72.5,
      age: 24,
    },
  });

  await prisma.clientCoach.upsert({
    where: { coachId_clientId: { coachId: coach.id, clientId: athlete.id } },
    update: {},
    create: { coachId: coach.id, clientId: athlete.id },
  });

  const program1 = await prisma.program.upsert({
    where: { id: "prog-01" },
    update: {},
    create: {
      id: "prog-01",
      title: "Technique Fondamentale",
      description: "Maîtrisez les bases de la boxe : position, garde, déplacements et coups de base.",
      level: "beginner",
      category: "technique",
      duration: 4,
      coachId: coach.id,
      videos: {
        create: [
          { title: "Position et Garde", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 1, day: 1, order: 0, duration: 480 },
          { title: "Le Jab", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 1, day: 2, order: 1, duration: 360 },
          { title: "Le Direct du Droit", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 1, day: 3, order: 2, duration: 420 },
          { title: "Déplacements Latéraux", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 2, day: 1, order: 3, duration: 540 },
          { title: "Combinaison 1-2", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 2, day: 2, order: 4, duration: 480 },
          { title: "Les Crochets", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 3, day: 1, order: 5, duration: 420 },
        ],
      },
    },
  });

  await prisma.program.upsert({
    where: { id: "prog-02" },
    update: {},
    create: {
      id: "prog-02",
      title: "Conditioning Boxing",
      description: "Programme de conditionnement physique spécifique boxe. Améliore endurance, vitesse et puissance.",
      level: "intermediate",
      category: "conditioning",
      duration: 6,
      coachId: coach.id,
      videos: {
        create: [
          { title: "Échauffement Dynamique", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 1, day: 1, order: 0, duration: 600 },
          { title: "Corde à Sauter — Niveau 1", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 1, day: 2, order: 1, duration: 900 },
          { title: "Shadow Boxing Cardio", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 2, day: 1, order: 2, duration: 720 },
          { title: "Sac de Frappe — Rounds", url: "https://www.youtube.com/watch?v=KPn1dU4Asak", week: 2, day: 3, order: 3, duration: 1080 },
        ],
      },
    },
  });

  await prisma.programAssignment.upsert({
    where: { programId_clientId: { programId: program1.id, clientId: athlete.id } },
    update: {},
    create: { programId: program1.id, clientId: athlete.id, currentWeek: 1 },
  });

  for (const program of modules) {
    await prisma.programAssignment.upsert({
      where: { programId_clientId: { programId: program.id, clientId: athlete.id } },
      update: {},
      create: { programId: program.id, clientId: athlete.id },
    });
  }

  // Sample history is only added once
  if (await prisma.message.count({ where: { senderId: coach.id, receiverId: athlete.id } })) return;

  await prisma.message.createMany({
    data: [
      {
        senderId: coach.id,
        receiverId: athlete.id,
        content: "Salut Alex ! Comment s'est passé l'entraînement d'hier ?",
        createdAt: new Date(Date.now() - 86400000),
      },
      {
        senderId: athlete.id,
        receiverId: coach.id,
        content: "Super coach ! La combinaison 1-2 commence à devenir fluide",
        createdAt: new Date(Date.now() - 82800000),
      },
      {
        senderId: coach.id,
        receiverId: athlete.id,
        content: "Parfait ! Pour demain, concentre-toi sur les déplacements. À vendredi pour le sparring",
        createdAt: new Date(Date.now() - 3600000),
      },
    ],
  });

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(18, 0, 0, 0);

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 5);
  nextWeek.setHours(17, 30, 0, 0);

  await prisma.session.createMany({
    data: [
      { userId: athlete.id, title: "Technique Jab-Direct", date: tomorrow, duration: 90, type: "training", status: "scheduled" },
      { userId: athlete.id, title: "Sparring 5 rounds", date: nextWeek, duration: 60, type: "sparring", status: "scheduled", notes: "Travailler la défense" },
    ],
  }).catch(() => {});

  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i * 7);
    await prisma.progress.create({
      data: {
        userId: athlete.id,
        weight: parseFloat((75 - i * 0.3 + (Math.random() - 0.5) * 0.4).toFixed(1)),
        date,
        note: i === 0 ? "Forme au top" : undefined,
      },
    }).catch(() => {});
  }

  console.log("Seeded successfully!");
  console.log("Coach: coach@demo.com / demo123");
  console.log("Athlete: athlete@demo.com / demo123");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
