# ENCHECK — Phase 0 : complément sur le décompte et suites

**Document de travail — 8 décembre 2026.** Complète l'[inventaire principal](phase-0-benin-inventaire-et-plan.md), sans constituer une validation juridique ni une recommandation de paie automatique. Aucun dossier réel ni bulletin n'a été examiné.

## Précaution sur la chronologie du dossier principal

L'horloge technique de l'environnement et certaines métadonnées héritées indiquent le 29 décembre 2026, alors que la date de référence de la session est le 8 décembre 2026. La chronologie réelle des consultations précédentes ne peut donc pas être établie avec certitude. L'inventaire principal, bien que daté du 8 décembre, comporte notamment des références présentées comme postérieures à cette date : ne pas les considérer comme disponibles ou applicables au 8 décembre sans vérification indépendante. Les dates de consultation individuelles ne peuvent pas être corrigées de manière fiable rétrospectivement. Cette réserve concerne notamment les références de décembre 2026 et ne préjuge pas de leur authenticité.

La première copie de travail située hors du dépôt n'est plus disponible dans l'environnement actuel. La copie publiée dans le dépôt a été conservée ; il n'est pas possible de certifier ici que sa fusion avec cette première copie était exhaustive.

## Équivalences : du texte au chemin de paie

- Le [décret 98-368, texte SGG](https://sgg.gouv.bj/doc/decret-1998-368/download), présente des durées d'équivalence selon emplois et secteurs. Son article 4 protège les durées de présence inférieures déjà pratiquées ; vérifier les textes ultérieurs, conventions et circonstances de chaque salarié.
- `src/data/pays/bj.js` contient un tableau descriptif `heures_equivalence`. Une recherche textuelle dans `src`, hors tests, n'a pas trouvé de référence à cette clé en dehors de sa définition. Ce constat ne permet pas d'exclure une lecture générique ou dynamique de la fiche.
- Dans le chemin examiné de `src/services/payrollService.js` (fonction qui rassemble les pointages par salarié), le barème est construit par `baremeHebdomadaire(reglesPays(countryCode, DOMAINE_HS))`. L'appel ne transmet ni métier ni secteur ni durée d'équivalence. Si `decompteHebdoLegal` est actif, ce barème et les journées sont transmis à `calculerRemunerationLegale`.
- Dans `src/lib/decompteHebdomadaire.js`, `baremeHebdomadaire` extrait des règles de durée et de majoration et utilise un seuil de repli en l'absence de durée numérique. Ce chemin précis ne montre pas de sélection sectorielle. Cela **n'établit pas** le résultat final de chaque bulletin : il faut suivre les autres chemins, les données fournies, les versions et les corrections de période avant de conclure à un impact.
- `src/components/ModaleDureePeriode.jsx` précise déjà, pour son estimation de contingent, que les équivalences sectorielles et dérogations ne sont pas intégrées. Cette réserve concerne cette estimation et ne démontre pas le comportement de tous les écrans ou bulletins.

### Scénarios à vérifier avant toute modification

1. Semaine complète fictive de 42 h en commerce de vente : distinguer les heures de présence et le travail effectif ; vérifier métier, champ, durée inférieure déjà pratiquée et convention applicable. Comparer manuellement source, écran et bulletin ; ne pas déduire automatiquement le montant du seul seuil.
2. Salarié fictif hors secteur à équivalence, même semaine : vérifier la règle de droit et les données nécessaires, sans supposer qu'une convention non vérifiée s'applique.
3. Durée de présence inférieure déjà pratiquée : documenter la preuve et examiner l'article 4 avant toute proposition de changement.
4. Semaine à cheval, temps partiel, nuit, dimanche, jour férié, modulation ou récupération : scénarios distincts, pas de déduction depuis des totaux mensuels. Les semaines à cheval et événements détaillés restent hors première livraison prévue.

Ces scénarios sont des **cas d'audit**, pas des résultats calculés ni une autorisation de modifier les paies. À confronter aux textes consolidés et à une validation compétente.

## Suite du plan d'implémentation

| Ordre | Livrable / critère de passage | État |
|---|---|---|
| 0 | Compléter la matrice texte–champ–période–source–code ; vérifier la date JO de l'AMO, les textes consolidés et obtenir conventions/avenants certifiés. Identifier les divergences et leurs limites. | En cours ; sources et points critiques encore ouverts. |
| 1 | Concevoir un référentiel commun multi-pays avec versions, sources, dates de validité et niveau de preuve ; prévoir la résolution des conflits et la traçabilité. | À concevoir après consolidation des cas. |
| 2 | Proposer les maquettes du dossier entreprise et du choix conventionnel ; validation utilisateur **avant tout frontend**. Formulations simples, inconnue distincte de non applicable. | À réaliser et faire valider. |
| 3 | Structurer catégories, grilles, ancienneté, primes et périmètres, avec pièces justificatives et historiques ; ne pas attribuer une convention automatiquement sans éléments. | À concevoir puis valider. |
| 4 | Expliquer la décision et ses sources ; d'abord des contrôles et simulations sans modifier les bulletins existants. | À réaliser après validation des règles. |
| 5 | Définir puis valider les calculs, gérer les versions historiques et photographier les paramètres ; conserver les anciens bulletins, sans changement silencieux. | À réaliser progressivement. |
| 6 | Piloter séparément EN NOUS sans convention propre déclarée et une simulation historique ABSU-CEP, sans affirmer que cet accord s'applique réellement. | À préparer avec données fictives. |
| 7 | Déployer progressivement, documenter limites et retours, puis étendre aux autres pays. | À planifier après pilote. |

Les absences en jours et les heures sur semaines complètes restent le point de départ. Aucun changement de la page Paie ou de l'onglet Préparation n'est autorisé en dehors du bouton déjà convenu ; les interactions sur les variables restent en modale.
