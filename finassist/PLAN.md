# PLAN — Clairo (nom de travail) : assistant financier & précomptabilité

## Constat initial
- Le dépôt `bentla` contient une app Next.js/Prisma sans rapport (plateforme boxe). Le MVP est donc créé dans `finassist/`, application indépendante, sans modifier l'existant.
- Environnement : Node 22, npm. Versions installées : Vite 8, React 19.3, Tailwind 4.3, TypeScript 7, Vitest 5, Zod 4, supabase-js 2.
- Pas de projet Supabase ni de clé OpenAI dans l'environnement → tout ce qui en dépend est **préparé et documenté** ; le reste est **réellement exécuté et testé** localement.

## Principes d'architecture
1. **Domaine pur et déterministe** (`src/domain`) : import CSV/XLSX, rapprochement, anomalies, TVA, KPI, relances, outils de l'assistant, export. Aucun appel réseau, tout est testable. Montants en **centimes entiers**.
2. **Deux backends interchangeables** derrière une même interface de persistance : `demo` (local, données fictives) et `supabase` (Postgres + RLS + Storage).
3. **L'IA suggère, le code décide** : l'extraction passe par une Edge Function (sorties structurées + validation Zod). Les chiffres de l'assistant viennent d'outils déterministes.
4. **Aucun secret côté navigateur.**

## Phases & critères de validation
| Phase | Contenu | Validation |
|---|---|---|
| 1 | Architecture, UI kit, navigation adaptative | `tsc` OK, navigation filtrée selon le profil (test) |
| 2 | Auth, schéma SQL, RLS, buckets | Migrations rejouées sur Postgres (PGlite) ; test d'isolation entre espaces |
| 3 | Import et extraction de documents | Schéma Zod : facture simple / multi-TVA / illisible / champs manquants / doublon |
| 4 | Import transactions + rapprochement | Tests : exact, ambigu, partiel, remboursement, versement Stripe, doublons d'import |
| 5 | Dashboard, anomalies, relances | KPI recalculés sur données démo ; relances générées |
| 6 | Assistant, TVA, export | Outils déterministes testés ; ZIP/CSV/PDF générés |
| 7 | Landing + démo | Données démo : 50 transactions, 35 documents, cas variés |
| 8 | Tests, build, déploiement | `npm test`, `npm run typecheck`, `npm run build` |
