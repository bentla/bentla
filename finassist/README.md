# Clairo — assistant financier et pré-comptabilité (MVP)

> Votre assistant financier retrouve vos factures, vérifie vos paiements et vous indique ce qu'il reste à faire.

Produit en **bêta**. Voir `PLAN.md`, `PROGRESS.md`, `ARCHITECTURE.md`.

## Démarrage rapide (sans backend)
```bash
npm install
npm run dev
```
Sans variables Supabase, l'app propose la **démonstration** (données fictives) et un mode local (données dans le navigateur).

## Commandes
```bash
npm run typecheck   # TypeScript
npm test            # tests unitaires / intégration (dont RLS sur Postgres via PGlite)
npm run build && npm run e2e   # tests Playwright + régénère public/screenshots
```

## Variables d'environnement
Voir `.env.example`. Frontend : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publiques). Serveur (Edge Functions) : `OPENAI_API_KEY`, `OPENAI_MODEL`, `ALLOWED_ORIGIN`. Resend/Stripe : phase ultérieure, non utilisés.

## Mise en place Supabase
```bash
supabase link --project-ref <ref>
supabase db push                      # applique migrations 0001 → 0005
supabase secrets set OPENAI_API_KEY=... OPENAI_MODEL=gpt-4o-mini ALLOWED_ORIGIN=https://votre-site.netlify.app
supabase functions deploy extract-document assistant delete-account
```
Dans Auth : activer la confirmation d'e-mail et définir l'URL du site. Après toute modification de `src/domain`, lancer `node scripts/sync-shared.mjs`.

## Déploiement Netlify
Importer le dépôt, dossier de base `finassist`, commande `npm run build`, dossier `dist` (déjà dans `netlify.toml`, avec redirection SPA et en-têtes de sécurité). Ajouter `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.

## Fonctionne
Démo fictive (50 transactions, 35 documents) · onboarding · navigation par profil · import de documents + extraction IA (avec clé) · correction à côté de l'original · import CSV/XLSX banque/Stripe/PayPal · rapprochement · justificatifs manquants · factures clients · relances en brouillon · anomalies · assistant · TVA/cotisations estimatives · export ZIP/CSV/PDF · export/suppression des données · landing.

## Manque / limites connues
- Pas d'invitation de membres dans l'interface (les rôles existent en base).
- Messages de l'assistant non persistés en mode live ; rapprochement multi-devises manuel uniquement.
- Pas de connexion bancaire/Stripe directe (imports de fichiers uniquement) ; pas d'envoi d'e-mails (Resend) ni de facturation (Stripe) : tarifs affichés à titre prévisionnel.
- Edge Functions et connexion Supabase **non exécutées dans l'environnement de développement** (voir `PROGRESS.md`).
- **Limites fiscales et réglementaires** : estimations de TVA/cotisations indicatives, taux marqués « à confirmer » et modifiables, régime fiscal jamais déduit du statut ; l'export n'est **pas un FEC** ; aucune conformité RGPD ou comptable n'est revendiquée sans audit externe ; ne pas téléverser de vraies données dans la démonstration.
