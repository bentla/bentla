# Résa EI — site de réservation + espace admin

Site de prise de rendez-vous en ligne pour une entreprise individuelle (institut, coiffure, coaching, soins…),
avec un espace admin pour gérer prestations, horaires, fermetures et réservations.
Next.js 16 · SQLite/libSQL (aucun service externe requis) · Tailwind 4.

## Démarrer

```bash
cd resa-ei
cp .env.example .env      # puis changer ADMIN_PASSWORD et SESSION_SECRET
npm install
npm run seed              # données de démo (facultatif)
npm run dev               # http://localhost:3000   · admin : /admin
npm test                  # tests de la logique de créneaux
```

## Ce que ça fait

**Côté client** : choix de la prestation → jour → heure → coordonnées. Page de confirmation avec lien privé
pour annuler (jusqu'à X h avant, réglable). Mentions légales générées depuis les paramètres.

**Côté admin** (`/admin`, mot de passe unique) : tableau de bord, liste des réservations (annulation avec
prévenance du client), prestations (prix, durée, visibilité), horaires par jour (2 plages), jours de
fermeture, règles (pas des créneaux, battement, délai minimum, horizon, fuseau).

## Garanties techniques

- **Pas de double réservation** : la disponibilité est recalculée côté serveur dans une transaction à
  chaque réservation (testé avec 6 requêtes simultanées : 1 acceptée, 5 refusées).
- Fuseau horaire géré explicitement (Europe/Paris par défaut), heures stockées en « minutes depuis minuit ».
- Admin : cookie signé HMAC (httpOnly), vérification à chaque page et chaque action, 5 essais / 15 min.
- Réservations : validation serveur, champ piège anti-robot, 8 réservations / h / IP.
- Accessibilité : labels, erreurs près des champs, focus visible, cibles ≥ 44 px, `prefers-reduced-motion`.

## Mise en ligne

SQLite local ne persiste pas sur Vercel/Netlify. Deux options :
1. **VPS / Railway / Fly avec volume** : `DATABASE_URL=file:data/resa.db`, `npm run build && npm start`.
2. **Vercel + Turso** (gratuit) : créer une base Turso, renseigner `DATABASE_URL=libsql://…` et `TURSO_AUTH_TOKEN`.
   Le code est identique, les tables se créent au premier appel.

Variables : voir `.env.example`. En production `SESSION_SECRET` (32+ car.) est obligatoire.

## E-mails (facultatif)

Avec `RESEND_API_KEY` + `MAIL_FROM` (domaine vérifié chez Resend) : confirmation au client, notification à
l'exploitant, annulation. Sans clé, rien n'est envoyé et tout fonctionne.

## Limites connues / pistes

- Le limiteur de débit est en mémoire (une instance). Sur plusieurs instances : Upstash/Redis.
- Pas de paiement/acompte ni de rappel SMS : à ajouter selon le besoin du client (Stripe, SMS).
- Pas de fichier .ics ni de synchronisation Google Agenda.
- Mot de passe admin unique (pas de multi-utilisateurs).
