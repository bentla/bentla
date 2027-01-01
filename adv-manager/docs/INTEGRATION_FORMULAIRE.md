# Intégrer le formulaire à un site

1. Dans **Formulaires**, ouvrez le formulaire et ajoutez l'adresse du site dans *Sites autorisés à l'afficher* (une par ligne, avec `https://`). Un site absent de la liste ne peut pas l'afficher.
2. Copiez l'un des codes proposés sur la même page.

**Script (conseillé)** : la hauteur s'ajuste seule.

```html
<script src="https://VOTRE-APP/embed.js" data-form="CLE_DU_FORMULAIRE" async></script>
```

Le formulaire apparaît à l'endroit du script. Pour le placer ailleurs, ajoutez `data-target="id-de-l-element"`. `data-title` change le titre lu par les lecteurs d'écran.

**Iframe** : pour les outils qui interdisent les scripts. La hauteur est fixe.

```html
<iframe src="https://VOTRE-APP/f/CLE_DU_FORMULAIRE?embed=1" title="Demande de devis" style="width:100%;height:900px;border:0"></iframe>
```

**Lien direct** : `https://VOTRE-APP/f/CLE_DU_FORMULAIRE`, pour une signature d'email ou un QR code.

## WordPress, Wix, Webflow

Utilisez un bloc « HTML personnalisé » ou « Embed ». Si l'éditeur supprime la balise `script`, prenez l'iframe.

## Le formulaire ne s'affiche pas

- L'adresse autorisée doit être exacte : `https://exemple.fr` et `https://www.exemple.fr` sont deux sites différents.
- Le formulaire doit être publié.
- Si le site définit une politique CSP, elle doit autoriser `https://VOTRE-APP` dans `script-src` et `frame-src`.
