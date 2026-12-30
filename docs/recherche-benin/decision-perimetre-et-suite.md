# Décision de périmètre — socle juridique / conventions

> Cette note formalise la décision de périmètre donnée par le responsable du projet. Elle prévaut sur les propositions antérieures qui évoquaient déjà le Togo ou une extension multi-pays.

## Périmètre en cours

- Le travail actif porte sur **le Bénin uniquement** : vérification documentaire, modèle multi-sources, consommateurs, écriture/lecture des liens, recette locale et documentation.
- Le Togo et les autres pays ne font pas partie du périmètre opérationnel actuel. Le fait qu’un champ ou une fonction soit générique ne vaut pas autorisation d’étendre la recherche, d’ajouter des règles ou de préparer un lot pays.
- **Seul le responsable du projet** détermine quand tous les travaux béninois sont terminés et si/à quel moment un autre pays peut commencer. Aucun critère technique, date, disponibilité de l’équipe ou avis d’un chantier ne déclenche cette extension de lui-même.

## Garde juridique et de déploiement

- Les valeurs et attributions documentaires candidates du Bénin ne sont pas des règles validées et ne doivent pas être importées ou activées dans un calcul avant validation.
- Le contrat multi-sources et la migration SQL sont des propositions locales. Les tests PGlite ne constituent ni une revue juridique ni une autorisation d’appliquer la migration à un projet Supabase.
- Une source secondaire concordante n’établit pas son indépendance, l’authenticité/version du texte normatif ou l’applicabilité à une entreprise.
- Tant que le fondement, la version, la portée et l’applicabilité ne sont pas qualifiés, le calcul fail-closed doit bloquer le résultat présenté comme droit vérifié. Une simulation éventuelle doit rester distincte et explicitement signalée.
- Aucun import, déploiement, migration de staging ou migration de production n’est autorisé par cette note.

## Suite de travail dans le périmètre Bénin

1. Faire relire le schéma/RPC proposé par le propriétaire du socle; consigner les retours et décisions, sans assimiler une revue technique interne à cette approbation.
2. Compléter le modèle de provenance pour enregistrer séparément le type de support (copie officielle, reproduction secondaire, transcription, notice), l’indépendance éditoriale lorsqu’elle est connue, la version, l’état courant, les avenants/abrogations et l’état de validation humaine.
3. Vérifier que l’écriture, l’interface, la RPC et les consommateurs conservent ces états sans jamais promouvoir automatiquement une source secondaire ou une ancienne association.
4. Compléter la recette end-to-end fictive sur PGlite pour le parcours Bénin : écriture, lecture, présentation par règle, HS, durée et Planning, erreurs/ambiguïtés/conflits/blocages.
5. Obtenir les validations humaines nécessaires pour les règles béninoises concernées. Les contrôles techniques et tests ne les remplacent pas.
6. Présenter l’état au responsable du projet. Lui seul décide si le chantier Bénin est terminé et s’il ouvre ensuite le périmètre à un autre pays.

## État à la date de la note

- Contrat de liens multi-sources, RPC lecture/écriture et panneau d’administration : prototypés localement.
- Tests SQL : PGlite jetable; aucun projet Supabase distant touché.
- Les distinctions produit attendues sont portées dans la proposition locale : type/indépendance du support, statut et dates de version, état des avenants/abrogations, revue humaine et portée sont persistés, auditables et projetés par la RPC; interface d’écriture et consommateurs fail-closed adaptés. Recette PGlite ciblée : 165 tests réussis sur 8 fichiers. Cette évolution n'a pas été relue par le propriétaire du socle et n'est pas déployée; son approbation reste bloquante. Les métadonnées de revue sont des données enregistrées, pas une validation juridique réelle.
- L'inventaire des 42 entrées a désormais un registre de triage individuel : chacune est non activable et porte ses questions de fondement, version, champ et applicabilité. Cela termine le repérage traçable, pas les vérifications juridiques elles-mêmes.
- Revue/approbation du propriétaire du socle et validation juridique humaine des règles : non obtenues. Ces approbations ne peuvent pas être produites par l'équipe technique ni remplacées par les tests; elles demeurent des prérequis bloquants.
- Recette ciblée relancée sur 8 fichiers : 163 tests réussis. Cela vérifie les parcours techniques déjà couverts, pas l'authenticité, la version en vigueur ou l'applicabilité juridique des règles béninoises.
- Import des candidats béninois et activation juridique des calculs : non réalisés.
- Pays hors Bénin : aucune suite autorisée avant décision expresse du responsable du projet.
