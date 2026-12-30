# ADV Manager

Application multi-entreprise qui reçoit les demandes de devis, les qualifie, prépare les devis, planifie les visites et relance les prospects. Livrée avec une démonstration **NetPro77** dont tous les prospects et tarifs sont fictifs.

## Démarrer en local

Prérequis : Node 22 ou plus, Docker.

```bash
npm install
```
```bash
npm run db:start
```
```bash
cp .env.example .env.local
```

Dans `.env.local`, reportez les clés affichées par la commande précédente (`SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`), puis renseignez `APP_SECRET` et `AUTOMATION_TOKEN` avec deux valeurs produites par `openssl rand -hex 32`. Pour la démonstration, choisissez aussi `DEMO_LOGIN_EMAIL` et `DEMO_LOGIN_PASSWORD`.

```bash
npm run seed
```
```bash
npm run dev
```

Ouvrez http://localhost:3000, puis « Ouvrir la démonstration ». `npm run seed` remet la démonstration à zéro.

## Présenter la démonstration

1. **Formulaires > Voir** : envoyez une demande comme un prospect.
2. **Demandes de devis** : la demande arrive qualifiée dans le Kanban.
3. **Préparer le devis > Valider > Simuler l'envoi** : le devis est calculé avec les règles de *Tarification*.
4. **Communications** : ouvrez l'email simulé et suivez son lien pour accepter le devis comme le client.
5. **Communications > Simuler un email reçu** : un email libre devient une demande.
6. **Automatisations** : validez un envoi en attente, ou avancez une échéance.

Aucun email réel ne part d'une organisation de démonstration : le code force la simulation et la base refuse les automatisations en mode réel.

## Vérifier

| Commande | Contenu |
|---|---|
| `npm test` | Moteur : formulaire, qualification, prix, créneaux, lecture d'emails |
| `npm run test:integration` | Isolation, rôles, cycle du devis, relances, webhooks, adaptateurs (base locale obligatoire) |
| `npm run build && npm run seed && npm run test:e2e` | Parcours complets dans un navigateur |
| `npm run lint && npm run typecheck` | Style et types |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Déploiement et services externes](docs/DEPLOIEMENT.md)
- [Intégrer le formulaire à un site](docs/INTEGRATION_FORMULAIRE.md)
- [Sécurité, données personnelles et limites](docs/SECURITE.md)
- [Workflows n8n](n8n/README.md)

## Ajouter un secteur

Un secteur est un modèle de données dans `src/sectors/index.ts` : questions, prestations et règles de visite, sans tarif. Le moteur (`src/core`) n'en connaît aucun. Une fois l'entreprise créée, tout se modifie dans l'administration.
