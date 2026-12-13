# L'en-tête bento — Heures supplémentaires

## Ce qui a changé

La page affichait « Heures supplémentaires » **deux fois** :

1. dans `PageHeader`, en blanc, sur une barre `rgba(15,15,25,.95)` avec `blur(20px)`
   et `#F59E0B` écrit en dur — trois valeurs hors charte ;
2. dans le contenu, en `<h1>` brun.

Entre les deux, le bandeau bogolan isolé. Le tissu ressemblait à une frontière
entre deux pages, et un lecteur d'écran annonçait deux titres de niveau 1.

Désormais : **un seul titre**, et le bogolan **fait le tour** du bloc.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `src/components/EnTeteBento.jsx` | le bloc : retour, titre, action |
| `src/components/EnTeteBento.css` | le cadre de tissu, la grille bento, le téléphone |
| `src/components/__tests__/EnTeteBento.test.jsx` | 8 tests, dont l'interdiction du second `h1` |

Les images du tissu sont **celles du produit** : `paie-bogolan-haut.webp` et
`bogolan-vertical.webp`. Aucun motif n'a été inventé.

## Les aperçus

| Fichier | Quoi |
|---|---|
| `mq-bento-A-cadre-tisse.png` | la maquette retenue (A), produite par génération d'image |
| `rendu-bento.png` | **le vrai composant**, monté, rendu par `rendu.mjs` |
| `rendu-bento-sombre.png` | le même en thème sombre |

⚠️ Ce que `rendu.mjs` est, et n'est pas. Le **HTML** vient d'`EnTeteBento`
monté pour de vrai : les mots, la structure, le `h1` et le `detail` sont ceux du
composant. La **pose** est reconstruite en SVG : Chromium ne se télécharge pas
dans cet environnement, donc les boîtes sont posées d'après les valeurs lues
dans `EnTeteBento.css` (26 px de cadre, 44 px de tuiles, 12 px de rayon, ombre
dure de 3 px). Une capture par navigateur décalerait de quelques pixels ; elle
ne changerait pas un mot.

## Une erreur à ne pas refaire

Les trois `.ttf` d'IBM Plex s'appellent, dans leur table `name` :

- `IBM Plex Sans Regular` (poids 400)
- `IBM Plex Sans SemiBold` (poids 600)
- `IBM Plex Sans Bold` (poids 700)

Les aperçus précédents utilisaient `Plex`, `PlexSemi`, `PlexGras` — **trois noms
qui n'existent nulle part**. resvg retombait silencieusement sur le premier
fichier chargé : tout sortait en Regular, et le faux gras ne se voyait pas. Il
faut déclarer les trois graisses en `@font-face` sous **un seul** nom de
famille, avec leur `font-weight`, puis écrire `font-weight` sur le texte.

## Le téléphone

Sous 640 px, le cadre passe de 26 à 14 px : sur 360 px de large, 26 px de
chaque côté mangeraient 52 px. Ce n'est pas le tissu qu'on retire, c'est son
épaisseur. L'action passe sous le titre, pleine largeur, pour rester atteignable
au pouce.
