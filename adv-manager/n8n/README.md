# Workflows n8n

n8n déclenche, ADV Manager décide. Délais, nombre de relances, simulation, validation et arrêt se règlent dans **Automatisations**, sans toucher à n8n. Les sept scénarios (accusé de réception, informations manquantes, demande non traitée, relance de devis, confirmation et rappel de visite, contrat à échéance) passent par ces quatre workflows.

| Fichier | Déclenchement | Rôle |
|---|---|---|
| `01-evenements.json` | Webhook | Réagit aussitôt à une demande, une visite ou une réponse |
| `02-relances.json` | 15 minutes | Exécute les relances arrivées à échéance |
| `03-boites-email.json` | 5 minutes | Lit les boîtes, puis relance |
| `04-entretien.json` | Chaque nuit | Expire les devis, supprime les fichiers orphelins |

## Installation

1. Importez les quatre fichiers (*Workflows > Import from File*).
2. Créez deux identifiants **Header Auth**, puis sélectionnez-les dans les nœuds concernés :
   - *ADV Manager - API* : nom `Authorization`, valeur `Bearer ` suivie de `AUTOMATION_TOKEN` ;
   - *ADV Manager - Événements* : nom `X-ADV-Token`, valeur de `N8N_EVENTS_TOKEN`.
3. Dans chaque nœud *Configuration*, remplacez `https://VOTRE-APPLICATION`.
4. Testez avec *Tester maintenant*, puis activez les workflows.
5. Copiez l'adresse de production du webhook `adv-manager` dans `N8N_EVENTS_URL`, côté application, et redéployez.

Si n8n ne répond pas à un événement, l'application le traite elle-même. Chaque relance est réservée avant exécution : un double déclenchement n'envoie pas deux emails.

Un workflow en échec signale une opération à examiner. Choisissez un *Error Workflow* dans les réglages n8n pour être prévenu.

Testé avec n8n 3.7.8 auto-hébergé : import, publication, refus d'un jeton absent, événements et déclenchements planifiés 02 et 03. Le workflow 04 a été importé et publié ; sa route a été testée séparément.
