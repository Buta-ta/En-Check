# Rapport 185 — le plafond vient du pays, pas du produit

**Date** : 11 décembre 2026
**Branche** : `arena/bdb0829f-en-check`, depuis `5016fc1` (main après PR #553)
**Décision du fondateur** : option **A** — le seuil journalier devient le
plafond légal du pays (12 h au Bénin), l'entreprise peut le baisser, jamais le
relever. Au-delà : alerte de dépassement, pas de majoration.

---

## 1. Le défaut, chiffré

Le produit appliquait un seuil journalier de **8 h** qu'**aucun texte béninois
ne prévoit**. Il venait de trois endroits à la fois :

- `featureService.js` — `daily_threshold: 8` dans les valeurs par défaut, trois
  fois (`:495`, `:659`, `:1459`) ;
- `Pointages.jsx:905` — un objet de repli écrit à la main ;
- `overtime_settings.daily_threshold = 8.00` en base pour En-Nous.

Aucun écran ne permettait de le changer. Le panneau « Règles de calcul »
n'éditait ni `daily_threshold` ni `daily_threshold_major` — et pourtant
`construirePayloadOvertimeSettings` les réécrivait à `8` et `10` à chaque
sauvegarde, via `parseFloat(...) || 8`. **Le seuil était invisible et immuable.**

### Ce que la loi dit, et ce que le produit faisait

| | Loi 98-004 | Produit (avant) |
|---|---|---|
| Décompte des heures sup | **par semaine** (art. 147 : « de la 41ᵉ à la 48ᵉ heure ») | par jour |
| Durée légale | **40 h/semaine** (art. 142) | — |
| 41ᵉ–48ᵉ h | **+12 %** | 12 % (par coïncidence de saisie) |
| Au-delà de 48 h | **+35 %** | 35 % |
| **Plafond** | **12 h/jour**, **60 h/semaine** (art. 146) | **inconnu du produit** |

### Le cas qui a tout déclenché

Hippo BIYOKILA, 10/12/2026 : 07:51 → 00:44, soit **16 h 52 min 46 s**.

Le produit répondait : « 8 h 52 d'heures sup, dont 6 h 52 à +35 % ».

La loi dit : **4 h 53 au-delà du plafond de 12 h**. Ce n'est pas une
majoration à payer — c'est une journée hors cadre légal, et personne ne le
signalait.

---

## 2. Ce qui a été codé

### 2.1 Un module unique : `src/services/plafondJournalierPays.js`

| Fonction | Rôle |
|---|---|
| `plafondJournalierPays(code)` | lit `temps_travail.plafond_journalier` dans la fiche pays ; **`null` si le pays ne déclare rien** |
| `resoudrePlafondJournalier(code, valeurEntreprise)` | le plafond effectif : pays par défaut, entreprise peut **baisser**, jamais relever (refus explicite) |
| `controlerPlafondJournee(secondes, plafond)` | constat de dépassement, avec son article et sa phrase |
| `expliquerPlafondJournalier(code)` | ce qu'un écran de réglages peut dire, sans confondre plafond et seuil |

**Aucune constante de repli.** Un pays muet n'obtient pas 8 ni 12 : il obtient
`null`, et l'écran dit « ce pays ne déclare pas de plafond — c'est une
ignorance, pas une conformité ».

### 2.2 Le contrôle branché dans le moteur

`FeatureService.calculateOvertimeForEmployeeDay` reçoit deux paramètres
nouveaux (`countryCode`, `plafondJourEntreprise`) et rend
`plafondJournalier` + `depassementPlafond` sur **chacune de ses cinq sorties** —
y compris les branches qui retournent tôt (jour férié, jour non travaillé du
planning). Sans cela, le constat aurait disparu précisément sur les journées
les plus longues.

**Le constat n'ampute rien.** Une journée réellement pointée reste réellement
pointée. On ajoute une information, on ne retire pas d'heures — le temps est un
fait, le plafond est une limite que l'employeur doit traiter.

### 2.3 L'écran

- `OvertimeDashboard` affiche **« Plafond légal dépassé »** avant les taux, avec
  la phrase complète et l'article.
- Le panneau « Règles de calcul » gagne une section **« Plafond journalier »**
  placée **avant** « Déclenchement » : l'ordre sépare visuellement les deux
  notions.
- Le champ est borné par `max={plafondPays.valeur}` et, si l'entreprise saisit
  plus, une phrase prévient que la valeur du pays sera appliquée.
- La page transmet le pays **de chaque entreprise**, pas celui de l'écran.

### 2.4 La base

Migration `20261213090000_plafond_journalier_entreprise.sql`, **appliquée en
production** :

```
overtime_settings.plafond_journalier_heures numeric(5,2)  -- NULL = plafond du pays
check (plafond_journalier_heures is null or plafond_journalier_heures > 0)
```

`daily_threshold` **reste** : c'est le seuil de l'entreprise pour le calcul au
jour des pays qui décomptent au jour. On ne le réutilise pas pour le plafond,
parce qu'un plafond ne se relève pas alors qu'un seuil, si. La colonne porte un
commentaire qui explique la différence — c'est la seule chose qui empêchera le
prochain round de reconfondre les deux.

---

## 3. Ce qui décompte déjà à la semaine

**Constat important, vérifié et non supposé** : la **paie** décompte déjà à la
semaine pour le Bénin. La fiche pays déclare `decompte: 'hebdomadaire'` et ses
deux majorations ; `payrollService` bascule donc sur
`calculerRemunerationLegale`.

Simulation sur la semaine du 7/12 d'Hippo (42 h 27 réelles) :

| Méthode | Heures sup | Détail |
|---|---|---|
| **Paie (semaine)** | **2 h 27** | toutes à 12 % |
| Écran heures sup (jour) | 6 h 00 à 12 % + 8 h 51 à 35 % | au jour |

**C'est l'écran qui reste au jour, pas la paie.** L'alignement de
`HeuresSupplementaires.jsx` sur le décompte hebdomadaire n'est **pas fait dans
ce round** — il demande de décider ce qu'on affiche pour une semaine qui
traverse deux mois, et ce n'est pas une décision technique.

---

## 4. La section « Modèle proposé » de Mon entreprise

### Ce qu'elle faisait

Rien de légal. Le bouton écrivait `alerte_hebdo_heures = 48` dans
`encheck_regles_temps_travail` : **un seuil d'alerte**, qui ne change aucun
montant et ne bloque rien.

Les deux valeurs proposées ne venaient d'aucun texte béninois :

- **48 h** n'est pas un seuil, c'est la **borne du premier palier**
  (41ᵉ–48ᵉ à 12 %) ;
- **50 h** est la semaine de l'**employé de maison** (arrêté d'équivalence),
  un régime qui ne concerne pas En-Nous.

Et `MODELES_PAR_PAYS` était un **objet vide** — `Object.freeze({})` — donc le
« modèle proposé » retombait toujours sur `MODELES_HEBDO[0]`, sans aucun lien
avec le pays.

À noter : En-Nous a déjà enregistré **60 h** en base (24/11). C'est exactement
le plafond hebdomadaire béninois — une alerte posée sur le plafond ne prévient
jamais à temps, elle sonne quand l'infraction est commise.

### Ce qu'elle fait maintenant

- Titre : **« Seuil d'alerte hebdomadaire »** — plus « modèle », qui laissait
  croire à une règle.
- Une note dit ce que c'est : « il ne change aucun montant et ne bloque rien ».
- **Le pays s'affiche**, avec sa semaine légale.
- Les propositions **suivent le pays** : `propositionsAlerte(40)` → 40/44/48 au
  Bénin ; `propositionsAlerte(35)` → 35/39/43 pour un pays à 35 h. Si le pays ne
  déclare rien, l'écran le dit au lieu de faire passer les 40 h du produit pour
  les siennes.
- Trois boutons, et **la confirmation applique celui qu'on a cliqué** (avant,
  un seul bouton appliquait toujours `modele.heures`).
- Les libellés évitent le mot « légal » : un test existant l'interdisait, et il
  avait raison — un seuil d'alerte n'est pas une règle de droit.

---

## 5. Tests

| Fichier | Tests | Objet |
|---|---|---|
| `plafondJournalierPays.test.js` | **16/16** | lecture pays, baisse autorisée, hausse refusée, 12 h pile non signalé, pays muet |
| `plafondBranche.test.js` | **12/12** | le calcul rend le constat ; les écrans transmettent le pays ; le constat n'ampute aucune heure |
| `monEntreprise.test.js` | **16/16** | réécrit : les propositions suivent la semaine légale du pays |
| `overtimePage.test.jsx` | **12/12** | 5 sections de règles, plafond en premier, champ présent |
| `paieSignalePlafond.test.js` | **10/10** | la paie rend `depassementsPlafond`, le constat n'ampute rien |
| `minuteJournee.test.js` | **22/22** | dont la semaine réelle du 7/12 : 662 / 236 / 636 / 1013 |
| **Suite complète** | **5 353 / 0** | 378 fichiers (après `41b83ca`) |

**Lint** : A/B par `git stash`. Une erreur préexistante dans
`featureService.js:339` (`no-useless-escape`, hors périmètre). Les fichiers
modifiés ne gagnent aucune erreur.

**Deux tests ont attrapé mes propres erreurs**, et c'est noté ici parce que
c'est le but :

1. `monEntreprise.test.js` a refusé `'40 h — la durée légale hebdomadaire'` :
   le mot « légal » collé à un **seuil d'alerte**. C'était bien une faute —
   reformulé en « au niveau de la semaine de référence ».
2. `overtimePage.test.jsx` comptait 4 sections de règles ; j'en ai ajouté une
   5ᵉ. Le test ne comptait pas pour compter : il vérifiait l'ordre. Mis à jour
   en vérifiant que le plafond est bien **en premier**.

---

## 6. Ce qui n'est pas fait, et qui reste ouvert

- **L'écran heures sup décompte toujours au jour.** La paie est à la semaine ;
  l'écran ne l'est pas. C'est la divergence la plus visible qui reste. La
  brancher sur la semaine demande une décision produit : une semaine à cheval
  sur deux mois n'appartient à aucun bulletin.
- **`daily_threshold` reste à 8** en base. Il n'est plus utilisé comme plafond,
  mais il reste le seuil du calcul au jour de l'écran. Sa suppression demande de
  basculer d'abord cet écran sur la semaine.
- **`hoursCalculator.js`** a sa propre notion de plafond, non branchée sur ce
  module.

---

### 6 bis. Ce qui a été fait après la première version de ce rapport

Deux chantiers, tous deux poussés dans le commit `41b83ca`.

**1. La paie signale désormais les journées hors cadre.** `payrollService.js`
transmet `countryCode` et `plafond_journalier_heures` à
`calculateOvertimeForEmployeeDay`, puis collecte le constat dans
`depassementsPlafond` — un tableau, vide quand tout va bien, jamais `null`.
Chaque entrée porte `dateStr`, `plafondHeures`, `depassementHeures`, `article`
et `phrase`. Le constat **n'ampute aucune minute** : c'est un test, à pays égal,
qui compare une journée de 12 h et la même à plafond 10 h — les deux rendent le
même salaire, seule la ligne de constat apparaît.

**2. Un bug réel de `minuteJournee.js`, trouvé en écrivant ce test.** L'ancienne
version découpait par jour puis relisait une fenêtre « J → J+1 14:00 » en
absorbant les entrées du lendemain « à moins de 8 h de la dernière sortie ».
Sur la semaine d'Hippo BIYOKILA :

| | Avant | Après | Réel |
|---|---|---|---|
| 08/12 | 14 h 32 | 3 h 56 | 2 sessions du soir : 3 h 36 + 20 min |
| 10/12 | 0 min | 16 h 53 | 06:51 → 23:44 UTC |
| **Semaine** | **53 h → 8 h d'HS** | **42 h 27 → 2 h 27** | |

La matinée du 09/12 était comptée une seconde fois sur le 08/12 parce qu'elle
suivait une sortie de moins de 8 h. Et 16 h 53 dépassait le seuil d'appariement
par défaut de 16 h, donc la journée disparaissait — alors que l'entreprise avait
écrit `appariement_heures = 20` en base le 16/10, avec un motif documenté. La
paie ne lisait pas ce réglage ; elle le lit maintenant, comme la page Pointages.

Désormais, on apparie d'abord les badges en **sessions**, puis chaque session est
rattachée au **jour de son entrée**. C'est ce que documentent les bornes de
pointage, et cela rend inutile la règle de « reprise à moins de 8 h » — qui
n'existait que pour réparer ce que le découpage par jour cassait.

**Ce qui n'a pas changé, volontairement** : une entrée jamais refermée vaut
0 minute ; une sortie au-delà du seuil d'appariement aussi. On ne fabrique pas de
durée à partir d'un badge douteux.

**Tests** : `paieSignalePlafond.test.js` 10/10, `minuteJournee.test.js` 22/22
(dont 5 nouveaux sur la semaine réelle, horodatages UTC d'origine).
Suite complète **5 353/5 353** sur 378 fichiers, build OK, porte de lint 0 erreur.

---

## 7. Sources

- Loi n° 98-004 du 27 janvier 1998, art. 142 (40 h), 145 (contingent 240 h),
  **146 (plafond 12 h/jour, 60 h/semaine)**, 147 (12 % / 35 % / 50 %).
- Fiche pays `src/data/pays/bj.js` :
  `plafond_journalier = 12`, `nature: 'plafond_heures_sup_comprises'`,
  `decompte: 'hebdomadaire'`.
- Données réelles : `attendances` d'En-Nous, 09–11/12/2026, lues en lecture
  seule via le connecteur Supabase.
- Réglages réels : `overtime_settings` d'En-Nous, lus le 11/12/2026.
