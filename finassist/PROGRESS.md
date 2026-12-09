# PROGRESS

Dernière vérification : `npx tsc --noEmit` ✔ · `npx vitest run` 64/64 ✔ · `npm run build` ✔ · `npm run e2e` 24/24 ✔ (Playwright, Chromium).

## Phases

- [x] **Phase 1 — architecture, UI, navigation** : Vite + React + TS, Tailwind 4, composants UI maison (style shadcn), thème clair/sombre, navigation par profil (`navFor`), layout responsive (menu tiroir sur mobile).
- [x] **Phase 2 — auth, base, sécurité** : migrations 0001–0005 (schéma, RLS, rôles, audit, limitation de débit, export/purge RGPD, stockage privé, règles fiscales versionnées, inscriptions bêta). Testé sur vrai Postgres (PGlite) : isolation entre espaces, rôles, contraintes, audit, stockage.
- [x] **Phase 3 — documents & extraction** : import glisser-déposer/photo/PDF/JPG/PNG/WEBP (validation par octets magiques), Edge Function `extract-document` (sorties structurées + zod + contrôles déterministes), correction manuelle à côté du document, statuts, détection de doublons.
- [x] **Phase 4 — transactions & rapprochement** : import CSV/XLSX (mapping, normalisation, doublons), Stripe/PayPal (un virement Stripe n'est pas une vente), moteur de rapprochement déterministe (exact / partiel / multiple / remboursement / ambigu), écran de validation, justificatifs manquants avec actions.
- [x] **Phase 5 — dashboard, anomalies, relances** : KPI calculés sur les données réelles avec avertissements de complétude, anomalies expliquées, factures clients (statut « en retard » seulement si les relevés couvrent l'échéance), relances en brouillon uniquement.
- [x] **Phase 6 — assistant, TVA, exports** : assistant à outils déterministes (repli local sans clé), TVA/cotisations estimatives versionnées et signalées, export ZIP + CSV + PDF (pas un FEC).
- [x] **Phase 7 — landing & démo** : landing (titre/sous-titre exacts, moteur de rapprochement interactif sur données fictives, 3 étapes, captures réelles, FAQ, sécurité, tarifs provisoires, formulaire bêta), mode démo (50 transactions, 35 documents, 10 factures clients).
- [x] **Phase 8 — tests & déploiement** : tests unitaires/intégration + e2e, `netlify.toml` (SPA + en-têtes de sécurité), README, ARCHITECTURE.

## Tests (64 unitaires + 24 e2e)

| Domaine | Fichier | Couvre |
|---|---|---|
| Extraction | `tests/extraction.test.ts` | simple, multi-TVA, illisible, champs manquants, doublon |
| Import | `tests/import.test.ts` | mapping, formats FR/EN, doublons, virement Stripe ≠ vente |
| Rapprochement | `tests/matching.test.ts` | exact, ambigu, partiel, remboursement, nom seul insuffisant |
| Démo / KPI / export | `tests/demo.test.ts` | 50 transactions, 35 documents, TVA, relances, assistant, ZIP/PDF |
| Sécurité DB | `tests/rls.test.ts` | isolation entre espaces, rôles, comptable limité, audit, stockage, bêta, purge |
| Profil | `tests/nav.test.ts` | utilisateur non assujetti à la TVA, navigation adaptée |
| Domaine partagé | `tests/shared.test.ts` | copie Edge Functions synchronisée |
| E2E | `e2e/run.mjs` | landing, démo, 10 pages, assistant, mode sombre, mobile 375 px sans débordement, état vide |

## Ce qui n'a PAS pu être testé ici

- Edge Functions (pas de Deno ni de clé OpenAI dans l'environnement) : le code est écrit et typé mais jamais exécuté ; la logique qu'elles appellent (domaine partagé) est testée.
- Authentification Supabase, synchronisation « live » et Storage contre un vrai projet : seules les règles SQL sont testées (PGlite).
- Les états « chargement » et « erreur réseau » sont implémentés (squelettes, toasts, message de l'assistant, bouton de réessai) mais seul l'état vide est vérifié en e2e.
