# DÉCISION — les formules de paie doivent-elles devenir déclaratives ?

**9 décembre 2026** · demande : « que faut-il pour égaler les avantages des concurrents ? »
Ce document tranche le chantier 5, et **ne le lance pas**.

---

## 1. La question, posée simplement

Aujourd'hui, les règles de calcul vivent **dans le code** (`taxationService.js`,
1 185 lignes) et les valeurs dans la base (`tax_brackets`, `contributions`,
`calculation_rules`). Ajouter un pays dont la formule diffère demande de
**modifier le code** puis de redéployer.

Les éditeurs multi-pays font l'inverse : ils décrivent les règles dans un
langage (JSON, ou un langage maison comme le **JetLang** de PayFit) et le moteur
**interprète**. Ouvrir un pays devient alors « écrire ses règles », sans
déploiement.

**Faut-il basculer En-Check vers ce modèle ?**

---

## 2. Ce que j'ai mesuré avant de répondre

**Répartition des 22 pays, par nombre de tranches :**

| Tranches | Pays | Qui |
|---|---|---|
| **0** | **10** | CF, CV, FR, GN, GQ, ML, NE, NG, TD, TG |
| 4 | 2 | CD, CM |
| 5 | 4 | BJ, CG, SL + 1 |
| 6 à 9 | 6 | BF, CI, GM, GH, SN, GA, GW |

**Méthode de calcul :** `progressive` pour 19 pays, **absente** pour 3 (CF, CG, GQ).

**Règles personnalisées (`custom_rules`) : 0 partout.** Le mécanisme existe,
il n'est jamais utilisé.

**Mécanismes déjà présents dans le moteur**, par simple lecture du code :
barème progressif, minimum de perception, abattement en pourcentage, abattement
fixe annuel, seuil de non-retenue, majoration en pourcentage, réduction familiale
(fixe ou en taux encadré), quotient familial, plafond de taux moyen, redevance
mensuelle par mois de paie, arrondi de base, arrondi d'impôt.

**Ce que ça veut dire :** le moteur n'est pas pauvre. Il couvre déjà une dizaine
de mécanismes réels, et **19 pays sur 22 s'expriment avec eux**. Il n'y a
aujourd'hui **aucun pays dont la formule exigerait un nouveau code** — le seul
trou quantifié est celui des **10 pays sans barème**, qui n'ont pas un problème
de formule mais un problème de **données manquantes**.

---

## 3. La décision

**ON NE LANCE PAS LE CHANTIER DES FORMULES DÉCLARATIVES MAINTENANT.**

Trois raisons, dans l'ordre de poids.

### ① Il résoudrait un problème que nous n'avons pas encore

Les 10 pays sans barème ne demandent pas un langage : ils demandent qu'on
saisisse leurs tranches. Le 11ᵉ pays hypothétique dont la formule serait
vraiment exotique n'est pas identifié. Construire un interpréteur pour un pays
qu'on ne connaît pas encore, c'est de l'ingénierie en avance de phase — la
forme la plus chère de la dette.

### ② Il déplace les erreurs de l'endroit où on les voit vers l'endroit où on ne les voit pas

Aujourd'hui, une formule fausse se corrige dans **un fichier**, et les tests la
couvrent. Dans un modèle déclaratif, la même erreur vit dans une **donnée** —
que l'on modifie sans revue de code, sans test unitaire, et sans que personne
ne voie le diff.

C'est exactement le défaut que nous venons de réparer deux fois cette semaine :
un bulletin qui affiche `BEN` et calcule en droit congolais, et une cotisation
maison marquée `pays` qui disparaît. **Les deux étaient des erreurs de donnée
silencieuses.** Un moteur qui interprète des formules rend cette classe
d'erreur beaucoup plus facile à créer et beaucoup plus difficile à voir.

Les éditeurs qui l'ont fait ont payé pour le savoir : ils encadrent le langage
par des tests de conformité, une certification par pays, un parallèle-run
comptable au centime. **Ce n'est pas le langage qui coûte, c'est le filet.**

### ③ Il bloquerait ce qui manque vraiment

Le vrai écart avec les concurrents n'est pas l'expressivité des formules. C'est :

- **les règles datées** — avant hier, un recalcul de janvier utilisait le barème
  de novembre, en silence ;
- **l'origine des règles** — une cotisation maison effacée au changement de pays ;
- **le verrou** — pouvoir « décider » de son taux d'impôt.

Ces trois-là sont faits (ou en cours) cette semaine. Ils rapportent plus, et
tout de suite. Un chantier de formules déclaratives les retarderait de plusieurs
semaines pour un gain hypothétique.

---

## 4. Ce qu'on fait à la place — et qui prépare le terrain

**On ne dit pas « jamais ». On dit « pas avant que trois conditions soient remplies ».**
Voici les trois, et elles se construisent dès maintenant.

### Condition ① — Un catalogue de formules, pas un langage

Avant d'interpréter des expressions libres, il faut **nommer** les mécanismes
déjà présents. Le moteur en implémente une dizaine ; aucun n'est décrit
quelque part que la base puisse lire.

C'est un travail **petit et sûr** : une table `encheck_formules_pays` qui dit,
pour chaque pays, **quels mécanismes** il utilise et **avec quels paramètres**.
Pas d'interpréteur, pas d'expression libre : un vocabulaire fermé.

Bénéfice immédiat, sans attendre le reste :
- un pays sans barème se voit **dès la lecture** (« ce pays n'a aucune formule ») ;
- une formule qu'on ne sait pas exprimer se signale **au lieu de retourner 0** ;
- et le jour où l'on ajoutera l'interpréteur, **le vocabulaire sera déjà là**.

### Condition ② — Un filet avant le langage

Trois garde-fous, dans cet ordre :
1. **des cas témoins par pays** — un bulletin réel par pays, au centime, comme
   le test `bulletinsEnNousDroitCamerounais` que nous venons d'écrire ;
2. **une exécution en parallèle** — nouveau moteur contre ancien, sur les
   bulletins passés, avant toute bascule ;
3. **une certification explicite** — un pays ne passe au déclaratif qu'après
   avoir été réconcilié, pas parce qu'on a déployé.

### Condition ③ — Une demande réelle, chiffrée

Le jour où un pays (le 23ᵉ) exige une formule qu'aucun mécanisme existant ne
couvre, on ouvre le chantier — avec **ce pays comme cahier des charges**, pas
dans l'abstrait.

---

## 5. Ce que cette décision coûte, honnêtement

**Ce qu'on perd en ne le faisant pas :**
- ouvrir un pays restera un travail de **développement**, pas de saisie. Environ
  une journée par pays qui s'exprime avec les mécanismes existants, davantage
  s'il en faut un nouveau.
- On ne pourra pas dire « n'importe quel pays en 48 h », ce que les éditeurs
  multi-pays mettent en avant.

**Ce qu'on gagne :**
- chaque formule reste **testable et relue** ;
- les erreurs restent **visibles** ;
- et on ne construit pas une machine à interpréter avant d'avoir un client qui
  en ait besoin.

**Le vrai risque de ce choix :** si En-Check doit couvrir 40 pays en un an,
le calcul « une journée par pays » devient intenable, et il faudra y revenir
vite. Ce n'est pas le cas aujourd'hui : 22 pays, dont 12 sans barème.

---

## 6. Ce que je recommande de faire maintenant

Dans cet ordre, et c'est compatible avec tout le reste :

1. ✅ **Origine des règles** — fait (9/12)
2. ✅ **Verrou** — fait (9/12)
3. ✅ **Règles datées** — fait (9/12), branchement du moteur à faire
4. ✅ **Lien de groupe** — fait (9/12), écran à faire
5. ⬜ **Catalogue de formules** (condition ①) — petit, sûr, utile dès la lecture
6. ⬜ **Cas témoins par pays** (condition ②) — commence par réutiliser le test
   existant sur EN-NOUS
7. ⬜ **Brancher les règles datées dans le moteur** — le vrai gain, déjà payé

---

## 7. Reproduire les chiffres

```sql
-- répartition des pays par nombre de tranches
select country_code, jsonb_array_length(coalesce(default_tax_brackets,'[]'::jsonb)) n
  from countries_payroll_config order by n;

-- mécanismes déjà présents
grep -nE "minimum_perception|abattement|majoration|quotient|reduction" \
  src/services/taxationService.js
```

---

## 8. Correctifs du 9/12 (soir) — trois défauts trouvés en branchant le verrou

Le travail ① « verrou » a révélé trois défauts qui n'étaient pas dans la liste,
et qui étaient **plus graves** que celui qu'on corrigeait. Ils sont mesurés,
corrigés, et gardés par des tests.

### 8.1 Le modèle importé se déclarait « personnalisé » (le défaut du 133, inversé)

| | avant le 133 | depuis le 133 | après ce correctif |
|---|---|---|---|
| défaut de colonne `origine` | `'pays'` | `'personnalisee'` | inchangé |
| `paie_remplacer_configuration` écrit `origine` | non | **non** | oui, déduite |
| conséquence au changement de pays | la règle **maison** est effacée | la copie du **pays** survit | chacune reste à sa place |

Contre-épreuve, transaction annulée :
`charger le modèle du Sénégal → css_employee, css_employer, ipm, cfce = 'personnalisee'`.
Donc `encheck_remplacer_par_modele_pays` (qui ne supprime que `origine='pays'`)
n'effaçait **rien** : le défaut « crtv/fne » du Cameroun, revenu par l'autre bout.

Correctif : la fonction écrit `origine` — valeur fournie si légitime, sinon
`'pays'` si la règle **existe vraiment** au modèle du pays, sinon
`'personnalisee'`. Plus une fonction de réparation
(`encheck_repare_origine_imports`) qui ne touche qu'une **copie exacte**
(même code, mêmes valeurs). En base au 9/12 : **0 ligne** concernée.

### 8.2 Le verrou du barème rendait la paie impossible dans 10 pays

| pays avec barème au modèle | 12 (BF, BJ, CD, CG, CI, CM, GA, GH, GM, GW, SL, SN) |
|---|---|
| pays **sans** barème | **10** (CF, CV, FR, GN, GQ, ML, NE, NG, TD, TG) |

Un verrou inconditionnel refusait toute saisie de tranche dans ces 10 pays — et
le message renvoyait vers « la configuration du pays », qui n'avait **rien à
corriger**. La règle juste est celle du 136 : on ne verrouille pas une décision
que la loi n'a pas prise. `refusVerrou(entree, acteur, { paysFournit })` :
`paysFournit: false` ⇒ l'écriture passe. Par défaut le verrou **s'applique**
(le silence ne désarme pas la loi).

L'écran dit désormais **avant le clic** pourquoi le bouton est bloqué, au lieu
de laisser saisir cinq champs pour refuser à la fin.

### 8.3 Supprimer était une porte de sortie du verrou

On refusait de **modifier** la CNSS ; le bouton « Supprimer » restait ouvert.
Une règle qu'on peut retirer n'est pas verrouillée, elle est décorative.
Corrigé pour les cotisations légales et pour les tranches (mêmes exceptions :
une cotisation maison reste supprimable, un pays sans barème reste libre).

### 8.4 La tranche n'écrivait pas son origine

Au 133, seule la cotisation écrivait `origine`. La tranche prenait le défaut de
colonne — `'pays'` avant le 133 (tranche maison effacée), `'personnalisee'`
après (copie du pays qui survit à tort). Les deux sont faux. Elle se déduit
maintenant comme la cotisation.

### 8.5 Le copier-coller entre entreprises ne copie pas du pays

`origine = 'pays'` veut dire « effaçable au changement de pays, la source est
le pays ». Une ligne recopiée depuis une **autre entreprise** n'a pas cette
source-là : elle devient `'personnalisee'`, avec `valeur_pays` conservée pour
dire de quoi elle s'écarte.

### Mesure finale

| | |
|---|---|
| tests | **316 fichiers / 4 426 tests** (contre 315 / 4 393) |
| eslint (`src/lib/origineRegle.js`, `ConfigurationFiscale.jsx`) | **0 erreur** (l'erreur préexistante « variable assignée jamais lue » est corrigée) |
| porte CI `eslint.gate.config.js` | 0 erreur |
| `vite build` | OK |
| données métier touchées | **aucune** : 20 cotisations / 28 tranches, toutes `'pays'`, comme avant |
| migration | `20261209180000_origine_import_modele_pays` appliquée |
