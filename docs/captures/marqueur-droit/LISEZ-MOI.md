# Le marqueur de droit — maquettes (aucune n'est encore codée)

Deux planches, en clair et en sombre, plus l'essai qui a tranché le dessin du
pictogramme.

| Fichier | Ce qu'il montre |
|---|---|
| `A-marqueur-et-page-allegee.png` | Le marqueur à ses trois tailles, l'infobulle au survol, et la page des heures sup une fois allégée |
| `B-panneau-deux-ecritures.png` | Le panneau qui s'ouvre au clic, en deux écritures : `A` l'explication seule, `B` l'explication puis le texte de loi |
| **`C-panneau-retenu.png`** | **LE CHOIX RETENU** : la forme `B`, enrichie des textes du Bénin — Code du travail (texte lu) et Convention collective de 2005 (lue partiellement), chacun avec son niveau de preuve |
| `essai-pictogramme.png` | La balance à 12, 15, 18, 24 et 32 px — quatre dessins comparés |
| `*-sombre.png` | Les mêmes planches avec les jetons du thème sombre |

## Ce que l'essai du pictogramme a établi

Quatre dessins ont été comparés à leurs tailles réelles. **Deux sont éliminés** :

- **les plateaux en gouttes creuses** se referment en étoile à 12 px — illisible
  dans un badge ou une cellule de tableau ;
- **le fléau en toit** devient un parapluie à 12 px.

Le dessin retenu est celui à **plateaux pleins** : il tient jusqu'à 12 px parce
que c'est la masse qui porte le sens, pas le trait. C'est la même leçon qu'au
logotype (D-025) : en petit, un contour fin ne survit pas.

## Comment ces images sont fabriquées

`capture.mjs` lit les couleurs dans `src/styles/tokens.css` et les polices dans
`public/fonts/`, puis dessine en SVG et rend avec resvg. **Aucune couleur n'est
recopiée, aucune police n'est inventée** — ce que la planche montre est ce que
le code produira s'il suit les jetons.

    node docs/captures/marqueur-droit/capture.mjs
    node docs/captures/marqueur-droit/essai-pictogramme.mjs

## Ce que la planche C ajoute, et d'où ça vient

Les deux textes béninois ne sont pas inventés : ils sont lus dans
`src/data/pays/bj.js`, dans les `sources` de l'obligation
`heures_supplementaires` — le même fichier que le moteur de conformité lit
déjà. Les deux cartes affichent le **niveau de preuve** que la fiche déclare :

| Source | Niveau déclaré dans la fiche | Ce que ça veut dire à l'écran |
|---|---|---|
| Loi n° 98-004 du 27 janvier 1998 | `PREUVE.LU` | Le texte a été ouvert et lu en entier |
| Convention collective du 30 décembre 2005 | `PREUVE.LU_PARTIELLEMENT` | Articles 50, 63 et 66 seulement |

Et l'avertissement repris de la fiche : **aucun arrêté d'extension n'a été
trouvé**, l'application de la convention à une entreprise non signataire n'est
donc pas démontrée. Le produit ne le cache pas.

Aucune interface n'est codée à ce stade : la maquette attend d'être validée.
