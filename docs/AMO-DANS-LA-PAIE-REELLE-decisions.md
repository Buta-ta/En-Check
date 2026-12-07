# L'AMO dans la paie réelle — la décision, et ce qu'elle coûte

**Date :** 24 octobre 2026
**Objet :** faire entrer l'AMO dans les bulletins réels, sans recalculer l'impôt.
**État :** livré, testé, poussé. Ce document explique **pourquoi** chaque choix.

---

## 1. Le constat de départ, mesuré

Le 24 octobre 2026, une recherche dans le code a donné ceci :

```
grep -rn "amo" src/services/payrollService.js   →  0 résultat
```

**L'AMO n'existait que dans le simulateur.** Aucun bulletin réel ne retenait un
centime, alors que le décret 2025-672 la rend obligatoire depuis sa signature.

**Ce que cela expose, chiffré** (art. 25 : 200 000 F par salarié) :

| Entreprise | Salariés | Retenu avant | Exposé |
|---|---|---|---|
| EN-NOUS | 6 | 0 F | 1 200 000 F |
| Épicerie du Port | 2 | 0 F | 400 000 F |
| Pharmacie Blanche Gomes | 6 | 0 F | 1 200 000 F |

Un simulateur qui décrit une obligation que la paie n'applique pas est **pire
qu'aucun simulateur** : il donne la certitude d'être en règle.

---

## 2. La décision qui coûte de l'argent — et qui a été mesurée

Faire entrer l'AMO dans le **brut** aurait deux effets. Les deux ont été
calculés sur une prime de 16 000 F/an (1 333,33 F par mois) :

| Effet | Montant | Pourquoi |
|---|---|---|
| CNSS salariale en plus | **+48 F/mois** | 3,6 % de 1 333,33 F |
| Base imposable en plus | **+2 000 F** | l'arrondi au millier fait glisser 239 000 → 241 000 |

**2 000 F de base imposable pour 1 333 F de revenu** : c'est l'effet de seuil de
l'arrondi au millier inférieur (CGI art. 514 §4). Le salarié paie l'impôt sur
une base qui a augmenté de 50 % de plus que son gain réel.

### La décision

> **L'AMO ne modifie NI le brut fiscal NI les cotisations légales.
> Elle est retenue à la source sur le NET.**

**Pourquoi.** L'article 10 du décret parle du « solde retenu à la source » —
c'est le vocabulaire d'une retenue sur ce qui est **versé**, pas d'une addition
au salaire. Et **aucune source consultée ne permet d'affirmer** que la prime
AMO entre dans l'assiette de l'ITS.

**Ce n'est pas une opinion déguisée en certitude.** Le test 4 de
`amoBulletinReel.test.js` verrouille ce choix : le jour où quelqu'un voudra
faire autrement, il devra casser un test et lire ce paragraphe.

---

## 3. Les trois états de l'AMO, et pourquoi ils sont distincts

La table `employee_amo` peut être dans trois situations. **Les confondre est
l'erreur la plus coûteuse du dossier.**

| Situation | Ce que le bulletin dit | Ce qu'il fait |
|---|---|---|
| Aucune ligne | « aucune couverture AMO enregistrée » | rien |
| Ligne, prime `NULL` | « l'AMO est due mais son montant n'est pas saisi » | **rien — surtout pas le tarif de référence** |
| Prime connue | 80/20 calculé | retenue + part patronale |

**Le cas du milieu est le piège.** La prime de référence (16 000 F/an pour un
adulte) existe, mais elle n'est **pas un montant dû** : c'est un tarif de
contrat collectif. L'appliquer comme un dû reviendrait à prélever sur un salaire
un montant que personne n'a signé.

---

## 4. Ce qui a changé dans le code

| Fichier | Rôle |
|---|---|
| `src/lib/ventilationPatronale.js` | **nouveau.** La ventilation, sortie du simulateur pour être partagée. Corps repris sans une ligne de modification. |
| `src/services/taxationService.js` | lit `taux_risques_professionnels` ; expose `ventilation`, `coutEmployeur`, `taux_risques_renseigne` ; ajoute l'AMO via `calculerAmoMensuelle` et `ajouterAmoAuxContributions`. |
| `src/services/payrollService.js` | `employerCost` porte les risques ; ventilation et AMO remontées sur le bulletin. |
| `src/components/BlocFiscalBulletin.jsx` | **nouveau.** Le bloc fiscal extrait de `FichesPaie.jsx`, avec le poste « Risques professionnels ». |
| `src/components/RegistreReglesPaie.jsx` | **nouveau.** Ce que l'entreprise a décidé, relu avec source et écart. |

---

## 5. L'écart qui existait entre le simulateur et la paie

| | Simulateur | Paie réelle, avant | Paie réelle, après |
|---|---|---|---|
| Mois de paie (ORTB) | ✅ | ✅ | ✅ |
| Taux de risques lu | ✅ | ❌ | ✅ |
| Ventilation affichée | ✅ | ❌ | ✅ |
| AMO retenue | ✅ | ❌ | ✅ |
| Coût employeur avec risques | ✅ | ❌ | ✅ |

**Un écart entre l'outil de contrôle et le document officiel est le pire des
deux mondes** : le contrôleur regarde le simulateur, voit tout en ordre, et le
bulletin remis ne dit pas la même chose.

---

## 6. La contre-épreuve

Faire entrer l'AMO dans le brut a été introduit volontairement dans le code :
**les tests 4 et 5 tombent.** Le code restauré : **9/9 reviennent.** Les tests
mordent, ils ne décorent pas.

Un défaut de la ventilation a par ailleurs été trouvé **en la déplaçant** : la
correspondance de poste cherche la chaîne `FAMILLE`, mais la ligne réelle
s'appelle « CNSS — prestations **familiales** » (un seul L). Elle tombe donc
dans « autres ». **Conservé tel quel** — on déplace du code, on ne le corrige
pas dans le même geste — et écrit noir sur blanc dans le test pour que la
correction soit un choix, pas un effet de bord.

---

## 7. Ce qui reste ouvert

- **Le taux de risques d'EN-NOUS n'est pas saisi.** C'est une donnée CNSS, pas
  une décision de logiciel. Tant qu'il manque, chaque coût employeur est
  sous-estimé et le bulletin l'écrit en rouge.
- **Aucune prime AMO n'est en base.** La table existe, elle est vide : aucun
  salarié n'a de ligne. Le bulletin dit « aucune couverture enregistrée ».
- **La vue salarié de l'AMO n'est pas branchée** : le salarié ne peut pas voir
  sa couverture depuis son portail.
- **Le fichier de déclaration AMO** (celui qu'on transmet à l'assureur) n'existe
  toujours pas.
