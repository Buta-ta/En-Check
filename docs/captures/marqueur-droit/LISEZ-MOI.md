# Le marqueur de droit — maquettes, puis le rendu réel

Deux planches, en clair et en sombre, plus l'essai qui a tranché le dessin du
pictogramme.

| Fichier | Ce qu'il montre |
|---|---|
| `A-marqueur-et-page-allegee.png` | Le marqueur à ses trois tailles, l'infobulle au survol, et la page des heures sup une fois allégée |
| `B-panneau-deux-ecritures.png` | Le panneau qui s'ouvre au clic, en deux écritures : `A` l'explication seule, `B` l'explication puis le texte de loi |
| **`C-panneau-retenu.png`** | **LE CHOIX RETENU** : la forme `B`, enrichie des textes du Bénin — Code du travail (texte lu) et Convention collective de 2005 (lue partiellement), chacun avec son niveau de preuve |
| `essai-pictogramme.png` | La balance à 12, 15, 18, 24 et 32 px — quatre dessins comparés |
| `*-sombre.png` | Les mêmes planches avec les jetons du thème sombre |
| **`E1-tableau-rendu.png`** | **LE RENDU APRÈS CODAGE** : le vrai composant, monté avec un réglage béninois |
| **`E2-panneau-rendu.png`** | **LE RENDU APRÈS CODAGE** : le vrai panneau, avec les deux sources du Bénin |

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


---

## Ce qui a été codé (09/12/2026)

| Fichier | Rôle |
|---|---|
| `src/components/MarqueurDroit.jsx` | La balance, trois tailles (pastille 18 px, trait nu 15 px, bouton 26 px), l'infobulle au survol et au focus clavier |
| `src/components/PanneauDroit.jsx` | Le panneau : explication, verdict, **sources lues dans la fiche du pays**, ce que les textes ne disent pas |
| `src/components/ConformiteTempsTravail.jsx` | Réécrit : **609 mots → 103**, une ligne par règle, un marqueur au bout |
| `src/services/__tests__/marqueurDroit.test.jsx` | 17 contrôles de non-retour |

### Ce que les tests empêchent de revenir

- la page repasse au-dessus de 150 mots ;
- un article affiché deux fois — `(art. 147). (art. 147)` ;
- `daily` / `weekly` en anglais dans la colonne « Vous » ;
- `BJ` affiché au lieu de « Bénin » ;
- le pluriel automatique `réglage(s)` ;
- un marqueur qui n'apparaîtrait que sur les lignes en problème ;
- une citation de loi recopiée dans le composant au lieu d'être lue dans la fiche.

### Comment les images E1 et E2 sont faites

`rendu-reel.mjs` monte les **vrais composants** et écrit leur HTML.
`rendu-svg.mjs` **lit ce HTML** — les textes, les chiffres, les états et les
sources sont donc ceux du code — puis pose la mise en page en SVG et rend avec
resvg.

⚠️ La mise en page est reconstruite, pas photographiée : Chromium ne peut pas
être téléchargé dans cet environnement (réseau bloqué). Les textes sont réels,
les positions sont fidèles à quelques pixels près.


---

## 13/12/2026 — la modale était transparente, et l'espace est dégagé

### Le bug

`FenetreModale` empruntait ses styles à `pages/MessagesSysteme.css` : le voile,
le fond, la largeur, les bordures, tout. Tant qu'il n'était monté que sur cette
page, personne ne le voyait. Sur les heures supplémentaires, la feuille n'était
pas chargée — d'où une fenêtre **transparente**, sans fond ni bordure, posée à
même la page.

Correction : `src/components/FenetreModale.css`, importée **par le composant**.

### L'espace

| Élément | Avant | Après |
|---|---|---|
| Panneau de conformité | 609 mots, un mémoire | **131 mots**, un tableau |
| Guide « Comment sont calculées… » | panneau ouvert, 101 mots | **replié** derrière son titre |
| Message d'erreur technique | `Could not find the function public.encheck_taux_hc_a_la_date…` en page | **traduit**, le message brut dans un `Détail technique` replié |

### Les deux signes

| Signe | Ce qu'il dit | Quand il apparaît |
|---|---|---|
| ⏱️ **L'horloge** | Le CALCUL : d'où vient le chiffre, ce qu'il inclut, ce qu'il ne compte pas | Sur les lignes qui ont un calcul à expliquer |
| ⚖️ **La balance** | Le DROIT : ce que le pays impose, l'article, la preuve | Sur les lignes qui ont une référence juridique |

Un signe qui s'affiche sans contenu est un signe qui ment : chacun n'apparaît
que s'il a quelque chose à dire.
