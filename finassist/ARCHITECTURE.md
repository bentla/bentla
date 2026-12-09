# ARCHITECTURE

## Principes
1. **L'IA propose, le code décide.** L'extraction renvoie du JSON validé (schéma strict + zod, `null` si absent) ; les calculs (rapprochements, KPI, TVA) sont déterministes.
2. **Montants en centimes entiers**, dates ISO traitées en UTC.
3. **Données incomplètes jamais présentées comme définitives** : chaque KPI porte un `caveat`.
4. **Aucun secret côté navigateur.** La clé OpenAI n'existe que dans les secrets des Edge Functions.

## Trois modes d'exécution
| Mode | Données | Usage |
|---|---|---|
| `demo` | fictives, localStorage (reconstruites après 7 jours) | landing → « Tester la démonstration » |
| `local` | localStorage + IndexedDB (fichiers), texte PDF via pdfjs | sans backend |
| `live` | Supabase (RLS), Storage privé, Edge Functions | production |

## Code
- `src/domain/` — logique pure, sans React : import, normalisation, rapprochement, anomalies, KPI, fiscalité, extraction, export. Copiée vers `supabase/functions/_shared/domain` par `scripts/sync-shared.mjs` (vérifiée par test).
- `src/store/store.tsx` — état unique (`Store`) ; `liveSync.ts` pousse les différences vers Supabase.
- `src/pages/` — une page par espace ; `src/components/` — UI.
- `supabase/migrations/` — 0001 schéma, 0002 sécurité (RLS, audit, RPC), 0003 stockage, 0004 règles fiscales, 0005 bêta.
- `supabase/functions/` — `extract-document`, `assistant`, `delete-account`.

## Sécurité
- RLS sur toutes les tables ; helpers `SECURITY DEFINER` (`is_member`, `has_role`, `can_write`, `is_owner`) ; un espace ne se crée que via `create_workspace`.
- Rôles : propriétaire, collaborateur, comptable limité (lecture seule).
- Journal d'audit par triggers ; limitation de débit des appels IA (`consume_rate_limit`).
- Fichiers : bucket privé, chemin `<workspace_id>/…`, URL signées, types/taille contrôlés (octets magiques côté client, bucket côté serveur).
- Contenu des documents = donnée non fiable (jamais une instruction pour l'assistant). Aucune écriture sensible sans confirmation ; aucun e-mail envoyé.
- RGPD : export JSON, suppression complète (`purge_workspace`, fonction `delete-account`), rétention (`apply_retention`).

## Rapprochement
Score pondéré (montant, date, fournisseur, référence). Confirmation automatique uniquement si montant exact **et** référence de facture **et** score ≥ 95 ; la ressemblance de nom seule ne suffit jamais. Ex æquo → « ambigu » : l'utilisateur tranche. Décisions utilisateur conservées lors des recalculs.
