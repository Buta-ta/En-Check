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


---

## 13/12/2026 (2) — « je ne valide pas », et la référence

Le premier jet posait un rang de trois tuiles dans un cadre de tissu. Retour du
responsable : **« je ne valide pas ce que tu as fait »**, avec la capture de
Paie & Fiscalité. Ce qui est demandé n'est pas un cadre autour d'une grille :
c'est **la planche de Paie**.

### Ce qui a été repris de `PaieWorkspace.css`, à l'identique

| Cote | Valeur | Pourquoi |
|---|---|---|
| lisière | 26 px | l'épaisseur du tissu sur tout le tour |
| contour | 2 px d'encre | le trait de la planche |
| rayon | `0 6px 6px 6px` | le coin haut-gauche est **carré** : c'est là que l'intercalaire entre dans la feuille |
| ombres | `3px 3px` puis `7px 7px` | le double feutre, aucune floue |
| bande de colle | 14 px | le pli entre les deux étages |
| bouton retour | 36 px, **rond**, 1,5 px d'encre | celui de l'image, pas un carré |
| feutre du titre | 5 px d'argile + 3 px d'encre | le double soulignement |

Le tissu n'est **pas** recopié : il vient de `PageCulturalBand`, avec
`pathname="/paie"` — la seule source des motifs (`culturalMotif.js`).

### Ce qui n'a PAS été copié de Paie, et pourquoi

- **La rubrique n'est pas un menu.** Dans Paie, le cartouche ouvre une liste de
  sept rubriques. Ici il n'y a qu'un écran : un tampon qui ressemble à un menu
  sans rien ouvrir serait un contrôle mort.
- **« Étape 1 sur 8 » est devenu « Étape 1 sur 1 ».** Recopier le 8 aurait
  annoncé sept écrans qui n'existent pas.
- **« PAIE ET FISCALITÉ » est devenu « HEURES SUPPLÉMENTAIRES ».** Un tampon qui
  nomme un autre module est pire qu'un tampon absent.

### Le rendu

`rendu-bento.png` — composé avec **la vraie image de bogolan**
(`public/images/paie-bogolan-haut.webp`), les **vraies polices**
(`public/fonts`, décompressées), et les textes réellement passés au composant.
La pose est reconstruite en pixels : pas de navigateur ici.


---

## 13/12/2026 (3) — la rubrique et l'étape sont retirées

Demande : « enlève ces infos : Vue d'ensemble, Étape 1 sur 1, toutes les
rubriques sont ici ».

| Retiré | Pourquoi c'était là | Pourquoi ça part |
|---|---|---|
| le cartouche « Vue d'ensemble » | recopié de Paie, où il nomme la rubrique ouverte parmi sept | ici il n'y a qu'une page, et il répétait le mot du titre |
| « Étape 1 sur 1 » | recopié de Paie (« 1 sur 8 ») | une étape unique n'est pas une étape |
| « toutes les rubriques sont ici » | la suite promise par Paie | il n'y a pas de suite |

Ce qui **reste** dans l'étage du bas : la période (`BÉNIN · 13 DÉCEMBRE 2026`)
et le tampon des modules réellement ouverts.

Deux tests tiennent le retrait : les textes ne s'affichent plus **même si on
repasse les props d'avant** au composant, et l'écran ne les lui passe plus.
