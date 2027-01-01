# Sécurité, données personnelles et limites

## Protections en place

| Risque | Réponse |
|---|---|
| Accès aux données d'une autre entreprise | Règles RLS sur chaque table et clés étrangères composites |
| Devis envoyé sans relecture | Un déclencheur Postgres exige un responsable connecté pour valider puis envoyer |
| Prix inventé | Calcul par règles uniquement ; pas de règle ou donnée manquante, pas de prix |
| Instruction cachée dans un email ou un document | L'IA n'a aucun outil, renvoie des champs fermés et doit citer la source ; une acceptation reçue par email est confirmée par un humain |
| Spam du formulaire | Champ piège, délai minimal signé, limitation de débit, Turnstile facultatif |
| Vol de jetons OAuth | Chiffrement AES-256-GCM, table inaccessible aux utilisateurs |
| Faux webhook | Signature vérifiée pour Resend et Cal.com, jeton pour n8n |
| Email réel en démonstration | Point de sortie unique qui force la simulation |

Les opérations sensibles figurent dans *Paramètres > Journal*, que personne ne peut modifier.

## Données personnelles

- **Accès** : la fiche d'un prospect permet d'exporter ses données.
- **Effacement** : la même fiche permet de les effacer. Les devis acceptés sont conservés pour vos obligations comptables.
- **IA** : l'analyse par OpenAI est désactivée tant que l'entreprise ne l'autorise pas dans *Paramètres*.
- **Emails sans rapport** : seul leur identifiant est gardé, pour ne pas les relire. Ni l'objet, ni l'expéditeur, ni le contenu.

À votre charge : politique de confidentialité, registre des traitements, contrats avec les sous-traitants (Supabase, Vercel, Resend, OpenAI) et durées de conservation. Aucune suppression automatique des anciens prospects n'est programmée.

## Limites connues

- Accepter un devis en ligne enregistre le nom, la date et la version. Ce **n'est pas une signature électronique qualifiée**.
- Gmail, Outlook, les agendas, OpenAI, Resend et Cal.com ont été testés avec des réponses simulées, pas avec de vrais comptes.
- Les boîtes email sont lues toutes les 5 minutes, pas en temps réel.
- Les heures sont celles de Paris ; les montants sont en euros.
- L'interface est en français uniquement.
