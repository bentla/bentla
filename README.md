# TLA — Train Like Athlete

## Lancer en local

    cp .env.example .env      # puis renseigner NEXTAUTH_SECRET
    npm install
    npx prisma migrate deploy
    npx prisma generate
    npm run db:seed           # comptes démo + les 12 modules
    npm run dev

## Mise en ligne

Il faut un hébergement avec un disque persistant (base de données et vidéos des élèves).
Définir DATA_DIR, DATABASE_URL, NEXTAUTH_URL et un NEXTAUTH_SECRET neuf, puis, une seule fois :

    npx prisma migrate deploy
    COACH_EMAIL=... COACH_PASSWORD=... npm run db:seed
