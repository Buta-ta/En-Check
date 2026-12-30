# Proposition de rattachements conventionnels — cas concrets Bénin

**Document de travail du chantier conventions.** Ce tableau ne modifie ni la fiche pays ni le socle, n'est pas un import, et ne détermine ni la vigueur ni l'applicabilité des dispositions. Il s'appuie sur les contrôles ponctuels du [rapport des 42 entrées](inventaire-42-et-parcours-heures-supplementaires.md), et non sur une nouvelle validation juridique. Les valeurs et références décrivent la photographie du commit `e68da08` ; la fiche peut évoluer.

## Trois cas documentés de façon limitée

La [transcription de la CCT générale du travail de 2005, article 9](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) a été consultée précédemment. C'est un support secondaire ; la [notice NATLEX de la convention](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371) identifie le texte, mais n'est pas une lecture de l'article 9. Copie signée, évolutions, champ et articulation avec les autres textes restent à vérifier.

| Clé de la fiche | Valeur observée | Rattachement proposé au niveau de la ligne | Étendue de la preuve | Applicabilité et questions |
|---|---|---|---|---|
| `essai_occasionnel_saisonnier` | 15 jours | CCT 2005, art. 9, rôle **fondement conventionnel proposé**, source `cct_2005` | Transcription de l'art. 9 consultée ; la notice de la source `cct_2005` ne constitue pas elle-même ce support. Distinguer le texte et le support réellement lu. | À établir ; vérifier catégorie, type de contrat, renouvellement et version. |
| `essai_execution` | 1 mois | CCT 2005, art. 9, rôle **fondement conventionnel proposé**, source `cct_2005` | Même contrôle limité, sans nouvelle lecture ni validation juridique. | À établir ; vérifier catégorie, type de contrat, renouvellement et version. |
| `essai_maitrise_cadre` | 3 mois | CCT 2005, art. 9, rôle **fondement conventionnel proposé**, source `cct_2005` | Même contrôle limité, sans nouvelle lecture ni validation juridique. | À établir ; vérifier catégorie, type de contrat, renouvellement et version. |

Ces trois liens proposés ne disent pas que la CCT s'applique à une entreprise ou qu'aucun autre texte ne porte sur l'essai. La loi 2017-05 et la CCT apparaissent parmi les sources de l'obligation parente : leur présence ne prouve pas que chacune fonde chacune des trois valeurs. Une disposition légale distincte doit rester une entrée distincte, même pour une valeur identique. Ne pas ajouter un fondement légal par déduction.

## Autres cas à comparer, sans attribution prématurée

- **Heures complémentaires** : le chantier socle a proposé dans son commit `865e4b5e` deux liens explicites vers l'arrêté 469, article 5, dont une règle à valeur non numérique. La preuve déclarée reste `RESUME_SEULEMENT` et l'applicabilité `a_etablir`. Ce constat est fondé sur la lecture du diff communiqué, pas sur une vérification directe de l'arrêté. La transcription de la CCT ne permet pas de convertir le résumé de l'arrêté en preuve lue.
- **Heures supplémentaires** : l'[article 66 de la transcription CCT](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) mentionne des majorations, un décompte et un diviseur. Il faut rapprocher chaque taux, condition et tranche du texte exact et des sources légales séparément, sans attribuer tous les taux à la CCT ou à la loi par simple similarité. La version, les cumuls et le champ restent à établir.
- **Périmètre technique** : dans le diff `865e4b5e`, `sourceId` conserve la première source de l'obligation à des fins de compatibilité ; `sourcesRegle` est distinct. Tant que tous les consommateurs n'ont pas été examinés, aucun champ historique ne doit être pris pour un fondement vérifié. Ce commit appartient à l'autre branche et n'est pas intégré ici.

## Proposition de contrat à confronter

Permettre plusieurs liens par règle, chacun avec rôle, texte visé et support réellement consulté ; zéro fondement identifié est un état valable. Séparer qualité de preuve, portée/version et applicabilité. Une notice bibliographique et une transcription peuvent être liées au même texte avec des rôles et états différents, sans donner à la notice une lecture qu'elle n'a pas. Garder ces choix comme proposition jusqu'à arbitrage commun des clés métier, UUID, API, migrations et compatibilité des consommateurs.

## Étapes restantes

1. Faire examiner ces trois cas par le chantier socle et comparer avec ses deux rattachements de l'arrêté, sans les importer automatiquement.
2. Vérifier copie/version/portée et documenter les cas multiples ou contestés, puis arrêter le contrat partagé et les tests adaptés.
3. Coordonner tout changement aux fiches, au socle, aux conventions ou aux calculs ; aucune migration de production sans validation préalable de l'utilisateur.
