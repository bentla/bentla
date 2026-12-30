# ADV Manager — cadrage technique

## 0. État du dépôt et décision d'implantation

Le dépôt contient déjà une autre application en production potentielle : la plateforme de coaching
**Train Like Athlete** (Next.js 16, Prisma, SQLite, next-auth). ADV Manager n'en partage ni les
utilisateurs, ni les données, ni la stack de persistance. Il vit donc dans `adv-manager/`, avec son propre
`package.json` et ses propres migrations. Sur Vercel, c'est un second projet dont le *Root Directory* est
`adv-manager`. Il peut être extrait dans son propre dépôt sans changer une ligne de code.

## 1. Architecture technique

```
 Site du client ──iframe/script──▶ /f/[clé]  ─┐
 Prospect ──liens signés──▶ /devis /rdv /completer │        ┌─ OpenAI (texte libre uniquement)
 Équipe ADV ──session──▶ /app/[org]/…          ├─▶ Next.js ─┼─ Resend / Gmail / Outlook / Cal.com
 n8n ──jeton──▶ /api/automation/*              │  (Vercel)  └─ Supabase (Postgres + Auth + Storage)
 Webhooks signés ──▶ /api/webhooks/*          ─┘
```

| Couche | Dossier | Règle |
|---|---|---|
| Moteur métier pur | `src/core` | Aucune E/S, aucun secteur en dur. Testé unitairement. |
| Secteurs | `src/sectors` | **Données** : champs, prestations, modèles. Jamais de tarifs. |
| Services serveur | `src/server` | Accès aux données, adaptateurs externes, pipeline email, automatisations. |
| Interface | `src/app`, `src/components` | Server Components + Server Actions. Aucun client Supabase dans le navigateur. |
| Base | `supabase/migrations` | Isolation, transitions d'état et montants garantis par Postgres. |

Décisions structurantes :

- **Déterministe d'abord.** Complétude, zone, urgence, visite, doublons et prix sont calculés par des règles.
  L'IA ne lit que le texte libre. Chaque valeur extraite doit être accompagnée d'une citation retrouvée mot
  pour mot dans la source, sinon elle est rejetée.
- **La base est l'arbitre.** Un devis ne peut pas passer à « envoyé » sans validation d'un responsable, même
  en appelant l'API Supabase directement (triggers). Les montants sont recalculés par Postgres.
- **n8n orchestre, l'application décide.** n8n déclenche les scénarios et gère les reprises ; l'application
  vérifie les conditions d'arrêt juste avant chaque envoi. Une relance ne peut donc pas partir sur un devis
  accepté entre-temps.
- **Un seul point de sortie email** (`src/server/email/send.ts`). Il force la simulation pour toute
  organisation de démonstration.

## 2. Modèle de données

```
organizations ─┬─ memberships ── users            (+ invitations)
               ├─ companies ─── contacts
               ├─ forms ─── form_fields
               ├─ services ─── pricing_rules
               ├─ quote_requests ─┬─ quotes ─┬─ quote_items
               │                  │          └─ quote_versions
               │                  ├─ appointments
               │                  ├─ attachments
               │                  └─ email_threads ─── email_messages
               ├─ workflows ─── workflow_runs
               ├─ email_templates
               ├─ integration_connections ─── integration_secrets (serveur uniquement)
               └─ activity_logs (ajout seul)
```

Toute table métier porte `org_id`. Les relations entre tables d'une même organisation utilisent des clés
étrangères composites `(x_id, org_id)` : une ligne ne peut pas référencer une autre organisation, même en cas
de bug côté serveur.

`form_fields.role` indique ce que représente un champ (email du contact, prestation, code postal…). Le moteur
raisonne sur ces rôles et sur des clés configurées, pas sur « surface » ou « nettoyage ».

### Rôles

| Rôle | Lecture | Demandes, devis, RDV | Valider et envoyer un devis | Configuration, membres |
|---|---|---|---|---|
| `viewer` | oui | non | non | non |
| `member` | oui | oui | non | non |
| `admin` | oui | oui | oui | oui |
| `owner` | oui | oui | oui | oui, y compris les propriétaires |

## 3. Parcours utilisateurs

1. **Prospect** : formulaire intégré → étapes conditionnelles → accusé de réception → complément éventuel par
   lien signé → choix d'un créneau de visite → consultation, acceptation ou refus du devis en ligne.
2. **Assistant ADV** : tableau de bord « à traiter » → fiche demande (complétude, alertes, doublons) → visite ou
   brouillon de devis calculé → demande de validation.
3. **Responsable** : relit le devis → valide → envoie → suit les relances et les indicateurs.
4. **Administrateur** : formulaire, prestations, tarifs, zones, modèles d'emails, automatisations, équipe.
5. **Email entrant** : lecture → classement → rattachement → action automatique si certaine, file de validation
   sinon. Une acceptation ou un refus reçu par email est **toujours** confirmé par un humain.

## 4. Priorités

- **P0** : isolation des organisations, formulaire dynamique, qualification, Kanban, devis validé par un humain, démonstration.
- **P1** : emails entrants, relances et conditions d'arrêt, visites, PDF et versions, indicateurs.
- **P2** : synchronisation de calendrier externe, analyse de documents, autres secteurs.

## 5. Plan d'implémentation

| Phase | Contenu | Vérification |
|---|---|---|
| 1 | Auth, schéma, RLS, formulaire, demandes | Tests RLS sur Postgres réel, soumission de bout en bout |
| 2 | Qualification, Kanban, tarification, devis, PDF | Tests du moteur, égalité des montants TS/SQL |
| 3 | n8n, emails, relances | Workflows importés et exécutés dans un vrai n8n |
| 4 | Visites, OAuth, calendriers, secteurs | Tests des adaptateurs avec réponses simulées |
| 5 | Sécurité, tests E2E, documentation | Suite complète et build de production |
