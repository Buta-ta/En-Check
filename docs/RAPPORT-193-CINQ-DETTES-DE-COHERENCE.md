# RAPPORT 193 — Cinq dettes de cohérence, fermées

**Branche** `arena/723c0479-en-check` · **PR** #563 · **Date** 2026-10-24

---

## Ce qui était demandé

Cinq points listés au récapitulatif précédent, dont un en **rouge** :

1. 🔴 le constat qui dit « non valorisées » ;
2. l'affichage de la ligne sur le bulletin — à vérifier ;
3. la période à cheval sur deux taux ;
4. l'âge du taux dans le constat d'écran ;
5. R2→R7 de l'audit algorithmique — numérotation différente.

---

## 1. 🔴 Le constat disait le contraire du bulletin

### Le défaut, tel qu'il était

Trois phrases, dans `ConstatHeuresComplementaires.jsx` :

> « Le produit les **compte** et ne les **valorise pas** »
> « Le produit ne calcule **aucun montant** pour ces heures »
> `tauxConnu: false` et `tauxComplementairesConnu: false`, en dur

C'était vrai au round 190. Depuis le 192, une heure complémentaire fondée est
**payée**. Sur le même écran, l'encadré annonçait « non valorisées » pendant
qu'un bulletin versait 8 250 F.

### Ce qui a changé

`tauxComplementairesConnu` n'est plus une constante : c'est le verdict de
`verifierTauxPayable` — **la même fonction qui garde le versement**. Deux
jugements écrits séparément finiraient par diverger ; l'écran dirait « sera
payé » et la paie ne paierait pas.

L'encadré distingue maintenant **trois** situations, qui n'appellent pas la
même action :

| Situation | Ce que l'écran dit | Ce qu'il faut faire |
|---|---|---|
| Aucun taux saisi | « comptées et non valorisées » | saisir un taux |
| Taux saisi, fondé | « comptées et **payées** », avec le taux et l'article | rien |
| Taux saisi, non fondé | « un taux est enregistré, mais il n'est pas payé » + le motif | relire le texte |

Le troisième cas existait dans le code mais **n'était montré nulle part** : un
employeur aurait vu « non valorisées » sur un taux qu'il venait de saisir, sans
savoir pourquoi.

---

## 2. La ligne sur le bulletin — vérifiée, pas supposée

J'ai d'abord constaté que l'écran affiche **tous** les `earnings` (aucun filtre
par code) et que le PDF itère dessus aussi. Puis je l'ai prouvé, parce qu'une
lecture de code n'est pas un test : `jspdf` est simulé et l'on regarde ce qui
est réellement écrit dans le document.

| Vérifié | Résultat |
|---|---|
| Le libellé « Heures complémentaires » est imprimé | oui |
| Le montant **8 250** figure dans le document | oui |
| La ligne de salaire de base n'a pas été écrasée | oui |
| Un bulletin sans heures complémentaires n'en imprime pas | oui |

---

## 3. La période à cheval sur deux taux — découpée, pour de vrai

### Le défaut

Le taux était lu **à la fin** de la période, puis appliqué à tout le mois. Un
taux entré en vigueur le 20 régissait donc les heures du 3 — des heures payées
selon une règle qui n'existait pas encore quand elles ont été faites. Le round
191 le **signalait** (`partiel`). Il ne le corrigeait pas.

### Ce qui a été codé

| Objet | Rôle |
|---|---|
| `valoriserSemaineParSemaine` | découpe les semaines, chacune au taux de **son lundi** |
| `encheck_taux_hc_historique` | nouvelle RPC : toutes les versions, ordre croissant |
| `historiqueDesTaux` | la lecture côté client |
| `buildPayrollSlip` | **une ligne de bulletin par taux**, pas par semaine |

### ⚠️ Pourquoi la semaine, et pas le jour

Les heures complémentaires se décomptent à la semaine (arrêté 469, art. 5). Une
semaine vit sous **un** taux : celui applicable à son lundi. La découper au jour
produirait sept montants dont personne ne pourrait dire lequel fait foi — et un
salarié payé à la semaine n'y verrait aucune différence.

### Le piège du vocabulaire, trouvé par le banc

`tauxApplicable` lit `valeur` / `dateEffet`. La table rend `taux` /
`date_effet`. **Le piège est silencieux** : une date d'effet absente ne lève
rien, elle fait tomber la ligne au filtre de date et rend « aucun taux » — un
résultat crédible et faux.

J'ai failli écrire un second vocabulaire dans `valoriserSemaineParSemaine`. La
normalisation se fait maintenant **au seul point d'entrée des données**, et
`tauxApplicable` n'a pas bougé : il est prouvé, et c'est l'appel qui était faux,
pas lui.

### Un exemple

> ⚠️ **EXEMPLE ARITHMÉTIQUE — AUCUN TAUX D'HEURES COMPLÉMENTAIRES N'EST FIXÉ PAR LA
> LOI BÉNINOISE.** Les 10 % et 20 % ci-dessous ne viennent d'aucun texte : ils servent
> à montrer qu'un taux qui change au milieu du mois produit deux lignes au lieu d'une.
> Ce qui est démontré est le **mécanisme**, pas les nombres. Voir
> `docs/HEURES-COMPLEMENTAIRES-DEUX-OBJETS-DEUX-QUESTIONS.md`.

Mars 2026, 8 h complémentaires : 2 h par semaine, lundis 2, 9, 16, 23. Taux (fictif) à
10 % jusqu'au 9, **révision à 20 % au 16**.

> **Pourquoi pas 12 % / 35 % (les vrais taux béninois) ?** Parce que ce sont les
> majorations des heures **supplémentaires** (art. 147), un **autre objet**. Les
> substituer aurait donné à ces nombres l'air d'avoir une source, et la source aurait
> parlé d'autre chose — une erreur plus grave qu'un exemple avoué.

| | Round 192 | Round 193 |
|---|---|---|
| Calcul | 8 h × 1,20 = **9 600** | 4 h × 1,10 + 4 h × 1,20 |
| Résultat | 9 600 | 4 400 + 4 800 = **9 200** |
| Lignes au bulletin | 1 | 2, chacune avec son article |

**Une semaine qu'aucun taux ne couvre n'est pas versée** — elle sort dans
`semaines_non_versees` avec sa raison, et le reste est payé.

---

## 4. L'âge du taux dans le constat

Fait avec le point 1 : l'encadré porte la fraîcheur de la source du taux.

⚠️ **Une source ancienne se paie quand même.** Le droit ne périme pas en douze
mois ; retirer une règle parce qu'elle est vieille remplacerait un droit par une
politique de maintenance. L'écran dit « ce taux repose sur un texte non
revérifiée depuis 2 ans 3 mois — la règle s'applique, elle mérite une relecture ».

⚠️ Et il ne dit **rien** quand le texte est frais : une ligne « relue il y a
3 jours » sur chaque bulletin serait du bruit.

---

## 5. Les deux numérotations

Trois collisions sur sept numéros entre deux listes vivantes du dépôt :

| Numéro | Liste A — `AUDIT-ALGORITHMES-ET-ANTICIPATION.md` | Liste B — rapports 189-193 |
|---|---|---|
| R5 | rapatrier les fonctions producteur | un temps partiel n'a pas le seuil de 40 h |
| R6 | niveau 2 de la cascade | un CDD qui finit |
| R7 | insight prescriptif | l'âge de la preuve |

**Aucune liste n'a été renommée** : les deux sont citées dans des documents
existants, et changer les numéros casserait les renvois.

La règle d'écriture est posée dans
`docs/RECOMMANDATIONS-DEUX-NUMEROTATIONS.md` : `R7 (droit)` et
`R7 (audit algo)`. Deux mots suffisent pour qu'on n'ait pas à ouvrir un
document.

**Côté liste A, rien n'est livré** dans ces rounds. `R1-fin` (Signaux),
`R2` (sept détecteurs) et `R7 (audit algo)` restent ouverts.

---

## 6. Ce qui n'est pas fait

| Point | État |
|---|---|
| **Une semaine à cheval sur deux dates d'effet** | Elle vit sous le taux de son lundi. Un taux qui entre en vigueur un mercredi ne s'applique qu'au lundi suivant. C'est le grain du décompte, et c'est signalé — pas caché. |
| **Le bulletin à l'écran ne montre pas le détail des semaines** | Les `tranches` sont dans les données, mais l'aperçu n'affiche que les lignes. |
| **R1-fin, R2, R7 (audit algo)** | Non commencés. |

---

## 7. Les chiffres

```
Suite complète : 428 fichiers / 6 075 tests — tous verts
Référence avant ce round : 425 fichiers / 6 033 tests
Build : OK (vite build)
```

| Fichier de test ajouté ou complété | Tests |
|---|---|
| `valorisationParSemaine.test.js` | 17 |
| `paieDecoupeLaPeriode.test.js` | 9 |
| `ligneHCSurLeBulletinImprime.test.js` | 4 |
| `ConstatHeuresComplementaires.test.jsx` (complété) | +5 |
| `tauxHeuresComplementairesSql.test.js` (complété, Postgres réel) | +6 |

### Un garde-fou, deux fois

Le test qui tient `FichesPaie.jsx` sous 2 000 lignes a cassé **deux fois** dans
ce round. Les deux fois, j'ai sorti la logique dans le service
(`contexteHeuresComplementaires`, `optionsHeuresComplementaires`) au lieu de
compacter des commentaires. La page est à 1 995.

Ce test n'est pas un obstacle : c'est ce qui empêche l'écran de redevenir le
fichier illisible où le défaut du `|| 8` avait pu se cacher.

---

> Le produit compte, cite l'article et dit son ignorance ; il n'invente ni taux
> ni conformité, et ne donne jamais d'ordre au nom de la loi.

Ce round n'a inventé aucun taux. Il a fait dire à un encadré la même chose que
le bulletin, il a daté chaque franc à la semaine qui le porte, et il a rendu
les deux numérotations impossibles à confondre.
