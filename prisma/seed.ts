/* eslint-disable @typescript-eslint/no-require-imports */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import path from "path";

const { PrismaLibSql } = require("@prisma/adapter-libsql");

const dbPath = path.resolve(process.cwd(), "dev.db");
const adapter = new PrismaLibSql({ url: `file://${dbPath}` });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding database...");

  const coachPassword = await bcrypt.hash("demo123", 10);
  const coach = await prisma.user.upsert({
    where: { email: "coach@demo.com" },
    update: {},
    create: {
      email: "coach@demo.com",
      name: "Coach Ben",
      password: coachPassword,
      role: "coach",
      bio: "Coach de boxe professionnel — 10 ans d'expérience",
    },
  });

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

  await prisma.message.createMany({
    data: [
      {
        senderId: coach.id,
        receiverId: athlete.id,
        content: "Salut Alex ! Comment s'est passé l'entraînement d'hier ? 💪",
        createdAt: new Date(Date.now() - 86400000),
      },
      {
        senderId: athlete.id,
        receiverId: coach.id,
        content: "Super coach ! La combinaison 1-2 commence à devenir fluide 🥊",
        createdAt: new Date(Date.now() - 82800000),
      },
      {
        senderId: coach.id,
        receiverId: athlete.id,
        content: "Parfait ! Pour demain, concentre-toi sur les déplacements. À vendredi pour le sparring 🥊",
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

  console.log("✅ Seeded successfully!");
  console.log("Coach: coach@demo.com / demo123");
  console.log("Athlete: athlete@demo.com / demo123");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
