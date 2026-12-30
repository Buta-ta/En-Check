# Rapport — round 187 : le droit du paiement entre dans le produit

**Date** : 24 octobre 2026
**Branche** : `arena/bdb0829f-en-check`
**Sources** : Code du travail béninois (loi n° 98-004 du 27 janvier 1998), PDF de
l'Assemblée nationale, **articles 220 à 222 lus verbatim**. Vérification croisée de
l'article 222 dans le « Code social et jurisprudence » publié par le Ministère du
Travail et de la Fonction Publique / Direction Générale du Travail :
https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf
(la recherche textuelle de cette copie gouvernementale restitue les articles 221 et 222).

---

## 1. Ce que j'ai trouvé en lisant, et qui a changé la décision

### Article 221

> « le salaire doit être payé à intervalles réguliers ne pouvant excéder quinze
> jours pour les travailleurs dont la rémunération est stipulée à l'heure, et un
> mois pour les travailleurs dont la rémunération est stipulée au mois »

Ce n'est pas « une fois par mois ». C'est un **intervalle maximal** : un
employeur qui paie le 2 puis le 28 respecte les deux délais et viole la
régularité.

### Article 222

> « Les paiements mensuels doivent être effectués **au plus tard huit jours
> après la fin du mois de travail** qui donne droit au salaire. »

### La contradiction, assumée

| Texte | Ce qu'il exige |
|---|---|
| art. 147 | les heures sup se comptent **par semaine** |
| art. 222 | le salaire du mois est payé dans les **8 jours** |
| art. 209 | le salaire est la **contrepartie du travail fourni** |

Une semaine qui commence le 29 juin finit le 5 juillet. Le 30 au soir, on ne
peut pas savoir si elle dépasse 40 h — et on ne peut pas attendre pour payer
juin. **Les trois ne peuvent pas être satisfaits ensemble.** Aucune exception
légale n'existe.

> ⚠️ **Ce que j'ai retiré.** Ma recommandation précédente — décaler les bornes de
> paie pour ne payer que des semaines entièrement contenues — **est illégale** au
> titre de l'article 222 : elle reporte d'un mois des sommes exigibles. Elle est
> retirée, et n'est pas codée.

---

## 2. Ce que j'ai codé

### 2.1 L'article 222 entre dans la fiche pays — `src/data/pays/bj.js`

La source `code_travail` déclarait avoir lu « articles 1 à 180 ». Elle déclare
maintenant **1 à 222**, avec l'URL du PDF qui porte réellement le texte, et
trois `ne_dit_pas` de plus.

Un **nouveau domaine** `paiement_salaire` (clé `paiement_salaire_bj`) est ajouté
au répertoire des obligations béninoises — il n'existait pas.

| Règle | Valeur | Article |
|---|---|---|
| périodicité mensuelle | 1 mois | art. 221 |
| périodicité horaire | 15 jours | art. 221 |
| **délai après fin de mois** | **8 jours** | **art. 222** |
| acompte à la demande | 50 % de la quotité mensuelle | art. 221 |

L'acompte est marqué `nature: 'droit_du_salarie'` — ce n'est pas une tolérance
de l'employeur.

**Trois choses que la fiche déclare ne pas trancher** : la semaine à cheval, la
date de paie (l'article fixe un délai, pas un quantième), les usages
dérogatoires de l'article 221 (l'arrêté ministériel n'a pas été lu).

### 2.2 L'écran prévient sur le jour de paie — `AlerteJourDePaiement.jsx`

`preferred_payment_day` existait depuis toujours, **défaut 28**, et **rien** ne
le confrontait à la loi.

Le champ dit « jour du mois » sans dire **de quel mois**. Le produit ne tranche
pas : il montre les deux lectures.

| Jour choisi | Ce que l'écran dit |
|---|---|
| 1 à 8 | **rien** — les deux lectures sont dans le délai |
| 9 à 28 | **« à vérifier »** — conforme dans le mois, hors délai le mois suivant |
| au-delà | **« hors délai légal »** — aucune lecture ne passe |

Sous le 9, rien : un avertissement permanent sur un cas légal apprend à ignorer
les avertissements.

### 2.3 Le rappel de clôture — `rappelCloturePaie.js`

C'est le cœur du round, et c'est **une interprétation**, pas un texte. La
mention est portée partout :

> Cette décomposition de la semaine à cheval sur deux mois est une
> interprétation, pas un texte. Les articles 147 (décompte hebdomadaire) et 222
> (paiement dans les huit jours) ne peuvent pas être satisfaits tous les deux
> quand une semaine traverse deux mois. Le produit paie le mois en provisoire et
> solde la semaine entière le mois suivant.

- `decouperLeMois` — quels jours payer, quelles semaines débordent, et **la
  semaine entière est toujours recalculée, jamais un morceau** ;
- `calculerRappel` — la soustraction : ce que la semaine a produit **moins** ce
  qui a déjà été payé ;
- `etatDeCloture` — `complet` / `provisoire` / `inconnu`.

### 2.4 Les quatre livrables

| Livrable | Où |
|---|---|
| champ « rappel de la période précédente » | `soldeSemainePrecedente` → `payrollService.buildPayrollSlip` |
| état de clôture par bulletin | `etat_cloture` sur le bulletin + `EtatClotureBulletin` à l'écran |
| calcul de la différence payé / dû | `calculerRappel` + ligne `overtime_rappel` dans le brut |
| écran d'explication | `ExplicationRappelPaie.jsx` |

---

## 3. Trois décisions de fond, et leurs raisons

### La différence négative n'est pas un rappel

Si le provisoire a payé plus que la semaine ne le justifie, il faut **reprendre**.
Le code de ligne est `overtime_rappel_negative`, le montant porte un **signe
moins**, et l'écran affiche « retenue, pas rappel ». Fondre les deux ferait
payer deux fois.

### Un rappel se valorise en heures, jamais en francs

`soldeSemainePrecedente` porte des **heures** ; la valorisation utilise le taux
horaire **de ce bulletin**. Réutiliser le montant du mois dernier
réintroduirait un taux qui n'est plus le bon depuis la dernière augmentation.

### La double clôture est refusée

Si le bulletin précédent s'était déjà déclaré `complet`, la semaine a déjà été
soldée. Le rappel est refusé et le refus est **tracé**, pas silencieux.

---

## 4. Deux défauts trouvés en chemin

### `joursPourLegal` n'était pas transmis

`getEmployeeEnCheckData` construisait la liste des jours… et ne la rendait pas.
Le découpage des semaines lisait donc une liste **vide** et déclarait tous les
bulletins `complet`. C'est le même défaut que `countryCode` au round 185 : un
champ qu'on ne transmet pas est un champ qui n'existe pas. Corrigé.

### `FichesPaie.jsx` a franchi sa garde

La page est gardée **sous 2 000 lignes** par `rapportsDureePaie.test.jsx`. Le
round l'a poussée à 2 062. J'ai extrait deux blocs plutôt que relever la
limite : `PanneauFiscalBulletin` et `EtatClotureBulletin`. La page est à
**1 974**.

---

## 5. Vérifications

| Contrôle | Résultat |
|---|---|
| suite complète | **388 fichiers / 5 518 tests verts** |
| build | ✅ |
| lint global | 375 problèmes — **375 avant, 375 après**, aucun ajouté |
| `bj.js` | ✅ 0 erreur |
| nouveaux composants | ✅ 0 erreur |

Nouveaux tests : 43 (module) + 19 (fiche BJ) + 15 (alerte) + 15 (explication)
+ 14 (branchement paie) + 10 (clôture et panneau fiscal) = **116**.

---

## 6. Ce qui reste ouvert

1. **L'arrêté ministériel** pris en application de l'article 221 (usages
   dérogatoires) n'a pas été lu. La fiche le dit ; le produit applique la règle
   générale et ne prétend pas que les dérogations n'existent pas.
2. **Aucune migration** n'a été nécessaire : le rappel se recalcule depuis les
   pointages, rien n'est stocké.
3. **L'article 197** (visite d'embauche dans les 8 jours, visite annuelle
   obligatoire) reste absent de la fiche — trou signalé, non traité ici.

---

*Aucune donnée de production n'a été modifiée. Aucun accès Supabase, Drive ou
Google Docs n'a été utilisé pour ce round.*
