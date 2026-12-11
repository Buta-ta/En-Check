# Rapport 178 — Le constat légal est branché, la baisse se régularise

**Date** : 24 octobre 2026 · **Commit** : `83d5b37` · **Suite** : 353 fichiers / 5088 tests / 0 échec

---

## Ce qui était cassé, en une phrase

Le constat de l'article 147 existait depuis le round 175, il était juste, il était affiché à l'écran — **et la paie ne l'a jamais lu**. Elle continuait à compter au jour.

Conséquence mesurable sur une entreprise béninoise :

| Semaine réelle | Payé au jour | Dû par l'art. 147 | Écart |
|---|---|---|---|
| 5 × 10 h = 50 h | 10 h | 10 h (8 à 12 %, 2 à 35 %) | heures justes, **taux faux** |
| 4 × 10 h = 40 h | **8 h payées** | **0 h** | trop-payé |
| 5 × 7 h 30 = 37,5 h | 0 h | 0 h | rien |
| 6 × 7 h 30 = 45 h | 0 h | **5 h à 12 %** | sous-payé |

Le trop-payé est le plus grave : il ne se plaint pas. Une entreprise peut payer 8 h de trop chaque semaine pendant des mois sans qu'aucun écran ne le signale.

## Ce qui est branché

`calculerRemunerationLegale` rend le décompte **payable**. Quatre refus délibérés :

| Refus | Motif |
|---|---|
| Pas de fiche pays | 25/50 % sont un défaut d'usine, pas un taux légal. Rien n'est versé. |
| Pas de taux horaire | Aucune rémunération sans lui. Rien n'est versé. |
| Dimanche et férié dans le volume hebdo | Ils ont leur majoration propre. Les compter les paierait deux fois. |
| Semaine coupée à la fin du mois | Elle est vue en entier — 50 h à cheval sur mars/avril restent 50 h. |

## Le branchement dans la paie

`getEmployeeEnCheckData` reçoit désormais `countryCode`. `loadPayrollSourceData` le lit depuis `enterprises`, et `FichesPaie.jsx` le transmet.

**Le chemin « au jour » reste intact** pour : un pays inconnu, un pays sans fiche complète, ou un pays qui déclare un décompte journalier. Basculer tout le monde d'un coup changerait des bulletins de pays dont on n'a pas lu la loi.

Les minutes légales **remplacent** les minutes au jour. Elles ne s'y ajoutent pas.

### Un bug attrapé par les tests

Un `...{...}` conditionnel suivi des propriétés historiques : le spread était **écrasé** par la ligne suivante, et les minutes légales valaient zéro. Le test a sorti `expected +0 to be 480`. Les deux sources se calculent maintenant dans des variables distinctes.

## « On régularise »

`appliquerRecalcul` accepte `regulariserBaisse: true`.

**Une baisse porte un motif différent : `MOTIF_TROP_PERCU`, pas « recalcul ».**

C'est le point qui compte. Un écart négatif étiqueté « recalcul » serait inexplicable dans six mois : personne ne saurait s'il faut récupérer la somme ou l'abandonner. Le motif dit trop-perçu, le montant reste lisible, et l'entreprise décide en connaissance de cause. Ce n'est pas au logiciel de trancher une créance — mais il doit rendre le chiffre exact pour que la décision soit possible.

L'original reste consultable dans tous les cas.

## Ce qui reste à faire

| | |
|---|---|
| Lancement du recalcul | Le moteur est prêt, la paie consomme le barème. Il reste à itérer les entreprises BJ et choisir les périodes. |
| Couverture BJ | 12/13 règles (bloquant : `retenue_sur_salaire`) |
| Taux horaire du recalcul | `calculerHeuresSuppLegales` le prend du profil ; à vérifier entreprise par entreprise avant un lancement massif. |

## Incident de branche

Un `git reset` inattendu a fait partir ma tête locale de `bf198df` (base de branche) au lieu de mes commits. Mon commit contenait donc tout l'historique aplati en une seule différence. Réparé par `git reset --soft` vers le distant : aucun fichier perdu, aucun contenu réécrit, 7 fichiers du round 178 recomités. Vérifié : `git diff HEAD origin/...` est vide.
