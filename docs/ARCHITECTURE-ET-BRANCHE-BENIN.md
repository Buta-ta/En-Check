# Architecture En-Check — état au round 188

**Ce document répond à une question simple : qu'est-ce qu'on est en train de
bâtir, et avec quoi ?** Il décrit ce qui existe dans le code aujourd'hui, pas
ce qui est prévu.

---

## 1. L'idée directrice, en une phrase

> **Le socle dit COMMENT prouver. Le pays dit QUOI prouver.**

Cette phrase est la décision du fondateur du round 153, et elle explique tout le
reste :

> « Il faut construire une architecture, et chaque pays aura un peu sa propre
> forme (ses spécificités) dans cette architecture là tout en suivant les règles
> de base établies pour tout le monde. »

L'erreur que cette architecture évite — et qu'on a commise une fois — c'est le
**moule** : un tableau de déclaration CNSS à 5 + 13 colonnes, qu'on aurait
laissé croire valable partout. Au Congo, les cotisations ne s'appellent même pas
CNSS (PVID, PF, AT_MP, CAMU, FOND_CONS, ACPE). Un moule aurait menti.

---

## 2. Les trois étages

```
┌─────────────────────────────────────────────────────────────┐
│  3. ÉCRANS ET MOTEURS                                       │
│     conformiteTempsTravail · eligibilitePays ·              │
│     moteurObligations · declarationSociale ·                │
│     decompteHebdomadaire · rappelCloturePaie · payrollService│
│     ⚠️ Aucun de ces fichiers ne contient un chiffre du droit │
├─────────────────────────────────────────────────────────────┤
│  2. LA FICHE PAYS  (src/data/pays/*.js)                     │
│     bj.js — 2 328 lignes · 16 sources · 14 domaines          │
│     cg.js — 204 lignes · 1 source · 14 domaines INCONNU      │
│     « QUOI déclarer, sous quelle forme, pour qui »           │
├─────────────────────────────────────────────────────────────┤
│  1. LE SOCLE  (src/lib/socleJuridique.js)                   │
│     PREUVE · NATURE · AUTORITE · ETAT_PAYS ·                │
│     DOMAINES_OBLIGATION · TYPES_CHAMP · FORME_DECLARATION   │
│     ⚠️ ZÉRO pays. ZÉRO article. ZÉRO chiffre.                │
└─────────────────────────────────────────────────────────────┘
```

Le fichier `architecturePays.test.js` **vérifie cette promesse** : aucun code
pays, aucun numéro de loi, aucun montant dans le socle. Si une ligne du socle
devait changer pour accueillir un pays, c'est que la ligne n'était pas à sa place.

---

## 3. Le vocabulaire du socle — ce qui rend une règle citable

### Le niveau de preuve (`PREUVE`)

| Valeur | Sens exact |
|---|---|
| `LU` | le texte a été **ouvert** et lu, article par article |
| `LU_PARTIELLEMENT` | quelques articles lus, pas le reste |
| `RESUME_SEULEMENT` | seul un résumé d'une base officielle a été consulté |
| `NON_LU` | l'existence est certaine, le contenu jamais vu |

Seuls `LU` et `LU_PARTIELLEMENT` autorisent à énoncer une règle
(`sourceFondeRegle`). **Un texte `NON_LU` ne fonde rien**, même s'il existe.

### L'état d'une obligation (`ETAT_PAYS`)

| Valeur | Ce que le produit a le droit de faire |
|---|---|
| `PROUVE` | calculer |
| `PLANCHER_LEGAL` | calculer, **au plancher** (la loi fixe un minimum) |
| `A_CONFIRMER` | **refuser** |
| `CONFLIT` | **refuser**, et dire que deux lectures s'opposent |
| `INCONNU` | **refuser**, et dire ce qu'il faut fournir |

`ETATS_UTILISABLES = [PROUVE, PLANCHER_LEGAL]`. Tout le reste est affichable,
jamais invoquable — c'est `obligationOpposable`.

C'est ce qui permet de dire « je ne sais pas » sans que ça ressemble à
« conforme ».

### Les 14 domaines (`DOMAINES_OBLIGATION`)

`temps_travail` · `heures_supplementaires` · `travail_nuit` · `conges` ·
`paiement_salaire` · `retenue_sur_salaire` · `bulletin_paie` ·
`rupture_contrat` · `registre_employeur` · `declaration_sociale` ·
`accident_travail` · `jeunes_travailleurs` · `femmes_enceintes` ·
`representation_syndicale`

> **Correction du round 188.** `paiement_salaire` avait été ajouté à la fiche
> BJ au round 187 **sans être inscrit ici**. Rien n'a cassé — et c'est ce qui
> rendait le défaut coûteux : `domainesManquants` ne le voyait pas,
> `comparerPays` l'ignorait, `couverturePays` annonçait « sur 13 domaines » pour
> une fiche qui en porte 14. Un domaine hors socle ne s'ajoute pas : il
> **disparaît des contrôles**. Le test `domainesHorsSocle.test.js` interdit
> désormais qu'une fiche déclare un domaine absent de la liste.

---

## 4. La fiche Bénin — inventaire complet

### Les 16 sources, et leur niveau de lecture

| Source | Ce qui a été lu |
|---|---|
| `code_travail` | **articles 1 à 222** (les 141-173 verbatim) |
| `loi_2017_05` | les **64 articles**, intégralement |
| `decret_2020_454_syndicats` | les **13 articles**, intégralement |
| `arrete_travaux_interdits_2021` | les **24 articles**, les 3 chapitres |
| `arrete_travaux_interdits_2000` | articles 1er à 11 |
| `decret_98_368` | articles 1er à 8 + tableau des 7 équivalences |
| `bulletin_paie_2003` | articles 1er à 6 + les 15 indications |
| `registre_employeur_2004` | résumé NATLEX, 3 fascicules |
| `code_securite_sociale` | articles 20, 22-28, 57, 59 |
| `cct_2005` | articles 50, 63, 66 |
| `aupsrve_2023` | articles 174 et 188 (version révisée) |
| `aupcap_2015` | articles 9, 15, 96, 166-167 |
| `cnss_listes_nominatives` | format 5 colonnes + 13 colonnes A-M |
| `cnss_declaration_paiement` | périodicités ≥ 20 salariés / en dessous |
| `taux_cnss` | page « Procédure de recouvrement » |
| `uemoa_absent_du_droit_du_travail` | ⚠️ une **absence** documentée |

### Les 14 obligations

| Domaine | État | Règles | Non fixé | Sources |
|---|---|---|---|---|
| `temps_travail` | PLANCHER_LEGAL | 6 | 2 | code_travail + décret 98-368 |
| `heures_supplementaires` | PLANCHER_LEGAL | 7 | 2 | code_travail + CCT 2005 |
| `travail_nuit` | PLANCHER_LEGAL | 3 | 2 | code_travail |
| `conges` | PLANCHER_LEGAL | 8 | 2 | code_travail + CCT 2005 |
| **`paiement_salaire`** | **PLANCHER_LEGAL** | **4** | **3** | **code_travail** |
| `retenue_sur_salaire` | A_CONFIRMER | 4 | 0 | AUPSRVE + AUPCAP |
| `bulletin_paie` | PROUVE | 0 | 0 | arrêté 2003 + code + CCT |
| `rupture_contrat` | PROUVE | 6 | 0 | loi 2017-05 |
| `representation_syndicale` | PROUVE | 4 | 0 | décret 2020-454 |
| `registre_employeur` | PLANCHER_LEGAL | 0 | 0 | code + arrêté 2004 |
| `declaration_sociale` | PLANCHER_LEGAL | 0 | 0 | code sécurité sociale + CNSS |
| `accident_travail` | PLANCHER_LEGAL | 0 | 0 | code sécurité sociale |
| `jeunes_travailleurs` | PLANCHER_LEGAL | 2 | 0 | code_travail |
| `femmes_enceintes` | PLANCHER_LEGAL | 15 | 3 | code + arrêté 2021 |

**Un seul domaine est `A_CONFIRMER`** : `retenue_sur_salaire` (la quotité
saisissable, art. 218 du code contre art. 174 de l'AUPSRVE). Le produit refuse
de calculer dessus — et le dit.

---

## 5. Qui lit la fiche, et pour quoi faire

Sept fichiers seulement touchent `data/pays`, et c'est volontaire :

| Fichier | Rôle |
|---|---|
| `conformiteTempsTravail.js` | `reglePays`, `reglesPays`, `baremePays`, `controlerConfiguration` |
| `eligibilitePays.js` | qui est concerné par une obligation (genre, âge, effectif) |
| `moteurObligations.js` | échéances, gabarits, couverture d'un pays |
| `declarationSociale.js` | forme déclarative d'un pays, écarts de taux |
| `sourcesLegales.js` | ce qui est citable, ce qui ne l'est pas |
| `registreAccidents.js` | délai de déclaration d'accident |
| `CouverturePays.jsx` | l'écran de suivi |

Le point important : **`payrollService.js` ne lit pas la fiche directement.** Il
passe par `reglesPays()` / `baremeHebdomadaire()`. La paie ne cite jamais un
article — elle applique un barème déjà résolu.

---

## 6. Le Congo — la fiche qui prouve l'architecture

`cg.js` fait 204 lignes contre 2 328 pour le Bénin, et c'est **le but**.

- **1 source**, `loi_45_75`, en `NON_LU` : `lu: 'Rien.'`
- **14 domaines déclarés**, tous `INCONNU`, aucun opposable
- aucune forme, aucun délai, aucun taux

C'est ce qui démontre que l'architecture accepte un pays dont on ne sait rien
**sans l'inventer et sans le confondre avec le Bénin**. Le test vérifie que
« 14 domaines déclarés » ne se lit pas comme « 14 règles connues ».

> ⚠️ Piège documenté dans le fichier : **CG** (Congo-Brazzaville, loi 45-75)
> n'est pas **CD** (RDC, loi 015/2002). Le code de la RDC a un article 167 =
> comité de sécurité et d'hygiène. C'est cette homonymie exacte qui a produit
> l'erreur du round 152.

---

## 7. Le contrat moral du produit

Trois règles que le code applique partout, et qui expliquent la moitié des
lignes de commentaires :

1. **Ne jamais répondre de mémoire sur un point de droit.** On cite l'article, ou
   on écrit `INCONNU`.
2. **Distinguer « je ne sais pas » de « c'est bon ».** `INCONNU` ≠ `PROUVE`.
   `null` ≠ `0`. `provisoire` ≠ `complet`.
3. **Dire ce que le texte ne dit pas.** Chaque fiche porte ses
   `ne_dit_pas` / `non_fixe_par_la_loi`. La fiche BJ en a 14 au total — c'est
   autant de promesses de ne pas inventer.

---

## 8. Ce qui manque, et qu'on voit

| Manque | Où c'est visible |
|---|---|
| `retenue_sur_salaire` en `A_CONFIRMER` | quotité non tranchée entre code et AUPSRVE |
| article 197 (visite d'embauche ≤ 8 j) | absent de la fiche, signalé |
| arrêté ministériel de l'art. 221 | non lu, écrit dans `non_fixe_par_la_loi` |
| heures complémentaires (temps partiel) | **aucune occurrence dans le produit** |
| Congo | entier, assumé |
| 12 autres domaines du socle au Congo | `INCONNU` |

---

*Document généré depuis le code au round 188. Les chiffres de ce document sont
vérifiés par `domainesHorsSocle.test.js` et `architecturePays.test.js`.*
