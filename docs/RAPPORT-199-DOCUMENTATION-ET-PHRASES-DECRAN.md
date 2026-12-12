# RAPPORT 199 — LA DOCUMENTATION DEVIENT UN LIEU

**Branche** `arena/a853f6c6-en-check` · **Suite** 453 fichiers / 6 534 tests verts · **Build** vert

---

## 1. Le problème, et il n'était pas de goût

Les écrans portaient **8 362 caractères** de texte d'aide sur six fichiers.
Trois choses de natures très différentes y vivaient au même poids visuel :

| Ce que c'est | Exemple | Ce qu'on en fait |
|---|---|---|
| **La phrase qui agit** | « ces heures sont comptées et non valorisées » | reste visible |
| **La portée** | « ce n'est pas une attestation de conformité » | repliée, jamais supprimée |
| **La méthode** | pourquoi la loi renvoie à un arrêté, ce qu'on a cherché | page de documentation |

La phrase du milieu est celle qui compte le plus, et c'est elle qui se noyait.

**Et le défaut était plus profond qu'une question de longueur :** la nuance
« ce n'est pas une attestation de conformité » existait déjà en **quatre
copies** — un paragraphe d'écran, un commentaire de code, un test, un rapport.
Quatre copies, aucune autorité. Le jour où l'une bouge, les trois autres
mentent sans que personne ne le voie.

---

## 2. La décision : une explication, une adresse, deux lectures

`src/data/aide/index.js` est la **source unique**. L'écran et la page lisent le
**même objet**. Ils ne peuvent pas se contredire — ce serait le même fichier qui
mentirait deux fois.

```
AIDE.HEURES_COMPLEMENTAIRES_TAUX
  ├─ resume        → la phrase de l'écran (200 caractères maximum, testé)
  ├─ constats[]    → une par situation : quand, resume, portee
  ├─ detail[]      → la méthode — documentation seulement
  └─ sources[]     → ce qu'elle établit, et où on l'a lu
```

⚠️ **`portee` n'est pas optionnel.** C'est le paragraphe qu'on est tenté de
couper faute de place, et c'est celui qui empêche de mal lire un constat.

---

## 3. Les deux composants

**`/documentation`** (`src/pages/Documentation.jsx`) — la page. Elle affiche
**tous les résumés même repliés** : on ne cache pas la réponse derrière un
accordéon. Elle se filtre, et son adresse est partageable :
`/documentation?article=contrat.verification` ouvre et amène à l'écran la bonne
note.

**`EnSavoirPlusDoc`** — le lien entre les deux. Il rend la phrase courte, un
repli pour la portée, et un lien vers la note complète.

---

## 4. Le classement, écran par écran

| Écran | Reste visible | Se replie | Part à la documentation |
|---|---|---|---|
| **Vérification du contrat** | « aucun point relevé », « le produit ne rédige pas de contrat » | « pourquoi ce n'est pas une attestation » | les trois paragraphes de méthode |
| **Constat heures compl.** | le régime temps partiel + **arrêté 469**, le verdict sur le taux, le dixième chiffré | « ce n'est pas un oubli, c'est une dette » | mur légal, avenant, plafond |
| **Taux heures compl.** | « la loi renvoie à un arrêté », le champ fermé et pourquoi | « ce que la saisie engage » | renvois ivoirien et togolais, refus de « la loi ne dit rien » |
| **Changement de fondement** | le taux en vigueur et son fondement | « pourquoi aucun bulletin passé n'est réécrit » | ce qu'un acte engage, gravité critique |
| **Heures supplémentaires** | plafond : « on peut le baisser, pas le relever » | « pourquoi le produit n'invente pas de plafond » | exemple 12 h/36 h, provenance du barème |

---

## 5. Le gain, mesuré au rendu

J'ai d'abord fait une mesure **fausse** : je comptais le JSX, alors que le texte
vit maintenant dans le référentiel. Le chiffre ne bougeait pas — et j'aurais pu
conclure que rien n'avait changé. Mesure refaite en rendant les écrans et en
comparant le texte visible au texte total :

| Écran | Avant (visible) | Après (visible) | Replié |
|---|---|---|---|
| Constat | 1 254 | **925** | 329 |
| Taux | 961 | **626** | 335 |
| Fondement | 612 | **335** | 277 |

Et **6 161 caractères de méthode** qui ne sont plus dans aucun écran.

---

## 6. ⚠️ Trois tests ont arrêté le travail, et ils avaient raison

Ce round a surtout consisté à **ne pas perdre de sens**. Trois garde-fous ont
parlé :

1. **L'arrêté 469 doit rester cité dans le constat.** Je l'avais relégué à la
   documentation. C'est une **preuve**, pas de la méthode : un constat sans
   référence est une opinion. Rétabli mot pour mot dans la phrase visible.

2. **La phrase « la loi ne dit rien » reste interdite à l'écran**, même entre
   guillemets. C'est une affirmation fausse qu'on refuse de laisser circuler.
   Le titre du repli a changé — et mon **résumé** aussi, qui la citait. Je
   l'avais réintroduite par la porte de derrière, dans un texte destiné à
   l'écran.

3. **« pas des heures supplémentaires » porte un sens que « pas
   supplémentaires » perd.** La tournure dit qu'on change de **régime**, pas
   qu'on retire un mot. Rétablie.

Un quatrième, plus ancien : R4 vérifiait « aucun `<a>` » comme raccourci de
« aucun document généré ». Un lien vers la documentation n'est pas un document.
Le test est devenu **précis** — chaque lien mène à `/documentation`, aucun ne
télécharge — au lieu d'être élargi ou jeté.

---

## 7. La documentation comme lieu

La page existait, mais on n'y arrivait que par un « En savoir plus » : une
réponse, pas un endroit. Une rubrique **Aide** lui donne sa porte.

⚠️ **Sa propre rubrique, pas un onglet de « Réglages ».** Un onglet de réglages
se lit « quelque chose à configurer ». La documentation n'a rien à configurer :
elle explique ce que le produit fait. La ranger là aurait dit le contraire de
son rôle.

⚠️ **Toujours visible, jamais derrière un module.** Une explication qu'on ne
peut pas lire sans avoir acheté l'écran qu'elle explique ne sert à personne. Le
test le vérifie avec `moduleActif: () => false`.

---

## 8. Ce que ce round ne fait pas

- Il **n'invente aucune explication** : chaque phrase décrit un comportement
  qui existe et qui est testé. Ce qui reste ouvert est dans `docs/`, jamais
  présenté à l'utilisateur comme un acquis.
- Il **ne touche pas** aux 18 fiches `identite/pages/` : ce sont des contrats de
  charte (motif, thème, route), pas des explications. Deux publics, deux
  documents.
- Il **ne relance rien**, ne notifie personne : il range ce qui était écrit.

---

## 9. États vérifiés

```
Test Files  453 passed (453)
     Tests  6534 passed (6534)
npx eslint src --config eslint.gate.config.js  → 0 erreur
npx vite build                                   → vert
```

Nouveaux fichiers de test : `aide.test.js` (20), `Documentation.test.jsx` (14),
`navDocumentation.test.js` (7).

---

## 10. Suite : les deux points laissés ouverts, traités

### 10.1 `BandeauNotifications` et `TraceNotifications`

J'avais jugé, au round précédent, que leur portée était déjà courte. En
relisant, j'avais **raison sur l'un et tort sur l'autre**.

**`BandeauNotifications`** — la phrase « « J'ai lu » est enregistré pour votre
compte uniquement » **reste visible**. Elle répond à l'hésitation qui précède le
clic (« est-ce que je ferme le sujet pour tout le monde ? ») : une réponse qu'il
faut déplier ne répond pas au moment où la question se pose. Seul le *pourquoi*
du décompte rejoint le repli.

**`TraceNotifications`** — j'avais classé « le décompte porte sur les
administrateurs actifs » comme de la méthode, et voulu le plier. **Un test a
dit non, et il avait raison.** Ce n'est pas une explication du produit, c'est la
correction d'un **piège de lecture** : un superadministrateur qui ignore que le
décompte exclut les comptes désactivés peut lire « 2 sur 2 » et croire
l'entreprise prévenue alors qu'un administrateur actif n'a rien vu.

> Une phrase qui empêche une mauvaise décision ne se déplie pas.

C'est la règle qui manquait à mon classement. Elle est maintenant écrite dans le
code, à l'endroit où la décision se prend.

### 10.2 Les 18 fiches `identite/pages/` — un TROISIÈME document

Elles ne pouvaient pas rejoindre `/documentation`. Leur contenu est un **contrat
de charte** : route, motif, position du bandeau, mesures exactes, notation. Le
seul « pourquoi » qu'elles contiennent parle de **forme** (« pourquoi cette page
et pas un quatrième onglet »), pas de droit du travail.

Les fusionner aurait produit un document que personne ne lit : un utilisateur
n'a pas besoin de connaître la taille des rayons, un designer n'a pas besoin
d'apprendre le droit du travail.

**Trois documents, trois lecteurs, trois questions :**

| Document | Question | Lecteur |
|---|---|---|
| `/documentation` | ce que le PRODUIT vérifie, et sur quoi | l'employeur, le RH |
| `src/data/aide/ecrans.js` | ce que cet ÉCRAN traite, et ce qu'il laisse | l'employeur, l'équipe |
| `identite/pages/*.md` | quelles FORMES cette page a le droit d'employer | le designer, le développeur |

`src/data/aide/ecrans.js` nomme, pour **11 écrans**, ce qu'il fait et ce qu'il
**ne fait pas**. C'est la seconde moitié qui compte : presque tous les défauts de
ce dépôt venaient d'un écran qui faisait, un peu, le travail d'un autre — la page
qui recalculait un seuil, l'encadré qui disait le contraire du bulletin.

⚠️ **`routes` EST VÉRIFIÉ CONTRE `App.jsx` PAR UN TEST.** Une table de routes
écrite à la main dérive au premier renommage, et personne ne s'en aperçoit avant
qu'un utilisateur clique sur un lien mort. Le test lit `App.jsx` et refuse une
route qui n'y existe plus.

⚠️ **Et un test interdit deux écrans de CALCUL.** La paie se calcule à un seul
endroit : deux chemins qui recalculent la même période finissent par diverger, et
c'est le salarié qui porte l'écart.

### 10.3 États vérifiés (suite)

```
Test Files  454 passed (454)
     Tests  6551 passed (6551)
lint        0 erreur
build       vert
```

Nouveaux tests : `ecrans.test.js` (13), quatre tests de plus dans
`Documentation.test.jsx`.
