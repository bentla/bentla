# Déploiement

## 1. Supabase

Créez un projet, puis appliquez les migrations :

```bash
npx supabase login
```
```bash
npx supabase link --project-ref VOTRE_PROJET
```
```bash
npx supabase db push
```

Dans **Authentication** :
- *URL Configuration* : `Site URL` = l'adresse de l'application ; ajoutez `https://VOTRE-APP/auth/callback**` aux adresses de redirection ;
- *SMTP* : configurez un expéditeur (Resend convient). Le service par défaut de Supabase est réservé aux essais.

## 2. Vercel

Importez le dépôt avec **Root Directory = `adv-manager`**. Renseignez les variables de `.env.example`. Toutes sont lues côté serveur : n'ajoutez aucun préfixe `NEXT_PUBLIC_`.

| Variable | Sans elle |
|---|---|
| `APP_URL`, `APP_SECRET`, `SUPABASE_*` | L'application ne démarre pas |
| `AUTOMATION_TOKEN` | Les routes appelées par n8n sont fermées : pas de relance planifiée |
| `RESEND_API_KEY`, `EMAIL_FROM` | Les envois restent simulés |
| `OPENAI_API_KEY` | Les emails sont lus par motifs, sans IA |
| `GOOGLE_*`, `MICROSOFT_*` | Connexion des boîtes et agendas indisponible |
| `TURNSTILE_*` | Champ piège, délai minimal et limitation de débit seulement |

Conservez `APP_SECRET` en lieu sûr. Le changer invalide les liens déjà envoyés et impose de reconnecter les boîtes email.

**Démonstration.** Avec `SEED_DEMO=true`, `DEMO_LOGIN_EMAIL` et `DEMO_LOGIN_PASSWORD`, chaque déploiement recrée l'organisation de démonstration : ce qui y a été saisi est perdu. Laissez `SEED_DEMO` absent sur une installation réelle.

**Premier compte.** `SIGNUP_ENABLED=false` par défaut. Créez votre utilisateur dans Supabase > Authentication > Users : à sa première connexion, il crée son entreprise, puis invite son équipe depuis *Paramètres*.

Contrôle : `https://VOTRE-APP/api/health` doit répondre.

## 3. n8n

Voir [n8n/README.md](../n8n/README.md). Sans n8n, les événements immédiats sont traités par l'application ; les relances planifiées exigent un appel régulier à `/api/automation/tick`, par n8n ou une autre tâche planifiée.

## 4. Resend

Vérifiez votre domaine (SPF, DKIM), puis créez un webhook vers `https://VOTRE-APP/api/webhooks/resend` pour les événements *delivered*, *bounced* et *complained*. Copiez son secret dans `RESEND_WEBHOOK_SECRET`.

## 5. Gmail et Google Agenda

Dans Google Cloud, activez *Gmail API* et *Google Calendar API*, puis créez un client OAuth « Application Web » avec cette adresse de retour : `https://VOTRE-APP/api/integrations/google/callback`.

`gmail.readonly` est une autorisation **restreinte** : ouvrir l'application à des clients extérieurs demande une validation de Google, avec un audit de sécurité. Prévoyez ce délai. Avant cela, seuls les utilisateurs de test ou ceux de votre propre organisation Google Workspace (application « interne ») peuvent se connecter.

## 6. Outlook et Microsoft 365

Dans Entra ID, inscrivez une application avec l'adresse de retour `https://VOTRE-APP/api/integrations/microsoft/callback` et les autorisations déléguées `User.Read`, `Mail.Read`, `Calendars.ReadWrite`, `offline_access`. Certaines entreprises exigent l'accord de leur administrateur.

## 7. Cal.com (facultatif)

*Intégrations > Cal.com* : indiquez votre page de réservation, générez le secret, puis créez dans Cal.com un webhook avec l'adresse et le secret affichés. Sans Cal.com, les créneaux proposés viennent des horaires de *Paramètres* et de l'agenda connecté.

## Avant d'activer les relances réelles

1. Saisissez vos propres tarifs et relisez les modèles d'emails.
2. Laissez chaque automatisation en **simulation** quelques jours et contrôlez les messages produits.
3. Passez en réel en gardant la **validation manuelle**, puis retirez-la si les messages conviennent.
