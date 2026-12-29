# Phase 0 Bénin — travaux existants et rectification

## Décision de méthode

Aucune demande aux administrations ou aux tiers : poursuivre avec les documents accessibles en ligne et en vérifier l'origine, la version, le champ et les passages effectivement lus. Une source officielle identifiée n'établit pas à elle seule l'actualité ou l'interprétation juridique d'un texte. Mentionner explicitement les éléments introuvables, sans les inventer ni bloquer tout le projet.

## Consultation du dossier Bénin

Le dossier [Bénin](https://drive.google.com/drive/folders/1Zj2LGThSvyqsWcQHAVu5SbqUt78YlkIS) contient notamment le sous-dossier [Benin suite](https://drive.google.com/drive/folders/1jDIKCuc4dHJLZOYCYCMyhJaZTTb01nWp), où se trouvent les trois rapports de cette phase 0. Les titres des 33 éléments directement présents dans Bénin ont été parcourus ; les documents suivants ont été lus pour cette reprise (pas tous les documents du dossier) :

- [Principe de construction des règles](https://docs.google.com/document/d/1D7XMTO-Zjo3tSN5zSPv6xtdu7BR3Eo5iq13U3Mee_CM/edit) : distinguer règles juridiques, conventions, pratiques de marché et décisions de l'entreprise ; ne pas transformer une pratique étrangère en droit béninois. Son affirmation qu'aucun texte national ne fixe un taux complémentaire doit rester limitée aux textes réellement vérifiés : la lecture intégrale de l'arrêté 469 reste à confirmer.
- [Guide droit et fiches pays](https://docs.google.com/document/d/1NieGTnrKwr2pP-pYcZgFG8niGfFNiIx6bwqZrb0d3Ag/edit) et [architecture](https://docs.google.com/document/d/17MHbeAYcS5dqNAoIaV0-kty6-4Kai_nDJZL4IMLQZGc/edit) : socle de preuve commun, fiches pays, moteurs séparés ; identifier texte, article, niveau de lecture et ce qu'il ne tranche pas. Ces documents décrivent un état historique et ne remplacent pas un audit du code actuel.
- [Audit des sources 172](https://docs.google.com/document/d/1xiue-G7Ig-UdMvDiCsnwNjN5pEElQGJxvTt6GX7r8gc/edit) : une référence « lue » ne prouve pas que l'URL contient le bon texte ou le bon article ; contradiction relevée entre pages CNSS. Les anciens constats et corrections demandent vérification dans l'état actuel.
- [Socle juridique 189](https://docs.google.com/document/d/1_23FwOmOf2bQePM0_PLL7vOnHBjwLgGVFX8aM4JTwqY/edit) puis [socle branché 191](https://docs.google.com/document/d/1cdPWuJEt2j_gnCqa03ENtJ0Ilhl9KvAvsg9DP_1vEqQ/edit) : les documents concernent des étapes successives ; le premier dit que le socle n'est pas encore branché, le second décrit un branchement sur l'écran des heures supplémentaires. Ne pas affirmer que l'ensemble de la paie lit le socle sans suivre tous les chemins et versions. Dans le dépôt actuel, des migrations portent déjà `encheck_socle_sources` et `encheck_socle_regles` : ne pas créer un socle parallèle sans audit.
- [Dette visible 198](https://docs.google.com/document/d/10lVXvrSR-OFzg1Cu3jqPoGQTE1sKuh6fg3zyOJnylG8/edit) : documente notamment une dette d'heures complémentaires non valorisées et un état provisoire ; à vérifier dans les parcours actuels avant toute évolution.

## Rectification — huit heures quotidiennes

Dans l'inventaire précédent, j'ai omis un élément important : la [loi 2017-05, art. 39, PDF de l'Assemblée nationale](https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf) prévoit que la durée quotidienne du travail effectif ne peut excéder huit heures, sauf dérogation fixée par décret en Conseil des ministres ou par les conventions collectives. Le texte prévoit aussi des dépassements en application des équivalences, heures supplémentaires et récupération, et un régime agricole annuel. Le texte a été consulté directement pour les art. 39–42 ; sa consolidation et les textes postérieurs restent à vérifier.

Cette référence donne un fondement textuel à une durée quotidienne de huit heures **sous réserves**. Elle ne suffit pas à conclure que chaque heure effectuée au-delà de huit heures dans une journée doit automatiquement recevoir une majoration alors que le total hebdomadaire est de 40 heures ou moins. Articuler la loi 2017-05, le Code du travail, la convention applicable, les dérogations et les faits avant de fixer un traitement. Le rapport principal a été rectifié au point 12.2.4. Aucun calcul ou donnée n'a été modifié.

Les art. 41 et 42 du même texte officiel relient respectivement la détermination du salaire à l'accord des parties dans le respect des conventions et de la loi, et les minima par catégorie aux conventions collectives, à défaut à un décret après avis du Conseil national du travail. Ils appuient le besoin de classification et de sources, sans permettre d'inventer des grilles absentes.

## Suites par ordre

1. Inventorier les sources effectivement accessibles et leurs versions ; lire les passages pertinents de la convention générale depuis les copies en ligne obtenables ; noter les avenants non retrouvés et le JO AMO non confirmé, sans démarches externes.
2. Consolider une matrice par règle (source, article, version, champ, preuve, état et effet produit), en réutilisant l'architecture et les travaux déjà présents.
3. Concevoir l'évolution du référentiel et du dossier conventionnel ; faire valider les maquettes avant tout frontend.
4. Préparer simulations et contrôles sans toucher aux anciens bulletins ; tester séparément les deux scénarios fictifs EN NOUS ; valider les calculs avant activation progressive et extension aux autres pays.
