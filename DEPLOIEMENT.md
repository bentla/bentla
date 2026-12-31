# Mettre TLA en ligne (Railway)

Durée : environ 15 minutes. Offre "Hobby" payante (environ 5 $ par mois, vérifie le tarif sur railway.com).
Les noms des boutons Railway peuvent avoir un peu changé.

## Avant de commencer

Sur GitHub, ouvre `bentla/bentla`, puis **Settings > General > Change repository visibility > Private**.

## 1. Créer le projet

1. Va sur railway.com et connecte-toi avec GitHub.
2. **New Project > Deploy from GitHub repo**, autorise l'accès, choisis `bentla/bentla`.
3. Vérifie dans **Settings** que la branche est `claude/boxing-coaching-app-cCyOS`.

Le premier démarrage peut échouer tant que les étapes suivantes ne sont pas faites.

## 2. Ajouter le disque (obligatoire)

Sur le service, ajoute un **Volume** avec le chemin de montage (**Mount path**) `/data`.
Sans lui, les comptes et les vidéos sont effacés à chaque mise à jour.

## 3. Créer l'adresse du site

**Settings > Networking > Generate Domain**. Copie l'adresse obtenue.

## 4. Renseigner les variables

Onglet **Variables** :

| Nom | Valeur |
|---|---|
| `NEXTAUTH_SECRET` | une suite aléatoire d'au moins 40 caractères (générateur de mots de passe) |
| `NEXTAUTH_URL` | l'adresse de l'étape 3, avec `https://` devant |
| `COACH_EMAIL` | ton adresse e-mail |
| `COACH_PASSWORD` | un mot de passe solide (8 caractères minimum) |

Lance le déploiement. Au premier démarrage, ton compte coach et les 12 modules sont créés.
Une fois connecté, supprime la variable `COACH_PASSWORD`, et `COACH_EMAIL` avec elle.
L'application ne permet pas encore de changer le mot de passe : conserve-le bien.

## 5. Ajouter un élève

1. L'élève ouvre le site et choisit **S'inscrire**.
2. Toi : **Chat > +**, saisis son e-mail.
3. Toi : **Programmes > Assigner à un athlète**.

## Sur téléphone

- iPhone (Safari) : Partager, puis "Sur l'écran d'accueil".
- Android (Chrome) : menu, puis "Installer l'application".

## À savoir

- Le disque de l'offre Hobby est limité à 5 Go, soit environ 25 vidéos d'élèves de 200 Mo. Il faudra supprimer les anciennes ou changer d'offre.
- Active les sauvegardes du volume dans Railway si ton offre les propose.
- Chaque nouvelle version envoyée sur GitHub redéploie le site.
