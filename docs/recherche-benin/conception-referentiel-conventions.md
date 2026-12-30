# ENCHECK — proposition de référentiel conventionnel multi-pays

Document de conception, pas une implémentation ni une validation juridique. Complète l'[inventaire](phase-0-benin-inventaire-et-plan.md), la [matrice](phase-0-matrice-conventions-bj.md) et les [branches](phase-0-branches-complement.md). La maquette jointe est une proposition à valider : aucune page, calcul ou donnée de paie n'est modifié.

## 1. Recherche publique complémentaire

| Recherche | Résultat et limites |
|---|---|
| Presse | La [notice FES](https://collections.fes.de/publikationen/ident/fes/06189) identifie la publication de 2008, éditée électroniquement en 2009, et propose un PDF présenté comme extrait. Cette notice confirme l'existence d'une publication, non la disponibilité d'une copie signée certifiée ni la situation actuelle. La transcription des articles ciblés est documentée dans le complément branches. Le texte 2017 signalé par la presse, ses annexes et ses rapports exacts avec 2008 restent non obtenus. |
| Banques et assurances | Les recherches réitérées n'ont pas permis de consulter le texte signé bancaire annoncé en 2026 ni le texte final assurances ; les articles d'actualité restent des indices et non des règles. Voir le [complément branches](phase-0-branches-complement.md). |
| Manutention | La transcription localisée comporte des blancs de signature et de date ; annexe III relative aux heures supplémentaires non obtenue dans les passages consultés. Rien ne démontre que ce document soit signé ou en vigueur. |
| AMO | [Notice du SGG](https://sgg.gouv.bj/doc/decret-2025-672/) : date du décret, 29 octobre 2025, mais pas de fascicule du JO identifié. [Portail Justice](https://textes.justice.bj/?page=14) : numéro vide et date fictive, inutilisables comme preuve. Le [décret SGG](https://sgg.gouv.bj/doc/decret-2025-672/download), art. 23 et 28, distingue délai à compter de publication et prise d'effet à signature. Date JO et échéance dérivée non confirmées ; les affirmations secondaires ne prouvent pas le fascicule. |

Ne pas déduire d'une recherche infructueuse qu'un avenant ou une convention n'existe pas. Aucun organisme n'a été contacté. La phase 0 reste partielle ; poursuivre les recherches accessibles sans retarder la préparation de l'architecture.

## 2. Ce qui existe réellement dans le dépôt

- `src/lib/socleVersionne.js` extrait des règles numériques des fiches et compare code et base, sans trancher les écarts. Il n'est pas un moteur général d'applicabilité des conventions.
- `src/services/socleJuridique.js` et `src/services/baremeDuSocle.js` utilisent notamment la RPC `encheck_socle_lignes` ; la migration `20261215090000_socle_juridique_versionne.sql` définit le socle versionné et `20261217090000_socle_lecture_entreprise.sql` traite ses accès. La lecture d'un barème ne démontre pas que toute la paie utilise ce socle.
- `FicheEmployeurModal.jsx` et `FicheEmployeModal.jsx` conservent un libellé libre `convention_collective`. La fiche employé utilise également `professional_category`, `echelon`, `classification` ; `FichesPaie.jsx` lit ces données. Ces champs ne prouvent ni l'applicabilité ni une correspondance à une grille.
- Conserver ces parcours, leurs sauvegardes et les bulletins existants. Un adaptateur de lecture et une migration éventuelle ne seront conçus qu'après audit complet des accès et des contrats de données ; ne pas convertir silencieusement les libellés en conventions vérifiées.

## 3. Modèle proposé — conceptuel, noms non contractuels

| Objet | Contenu minimum | Pourquoi |
|---|---|---|
| Source documentaire | Pays, titre, type (texte public, copie signée, transcription, commentaire), émetteur, URL ou pièce, passage/page, date de lecture connue, empreinte de version si pertinent, limites et droits d'accès. | Prouver ce qui a été lu, sans confondre annonce et acte ni mettre des données personnelles dans une URL. |
| Instrument et version | Identifiant stable, nature (loi, branche, entreprise…), pays, version, statut documentaire, dates distinctes de signature, publication, début/fin d'effet si connues et degré de certitude ; relation de modification/remplacement avec source. | Une date inconnue reste inconnue ; dater une source ne vaut pas preuve d'effet. Conserver l'historique, y compris découverte tardive et correction. |
| Périmètre | Activités, zone, entreprises ou établissements, personnel, exclusions, adhésion/extension avec preuves et périodes. | Distinguer l'annonce d'un texte, son champ déclaré et son applicabilité effective. Ne pas supposer que le secteur suffit. |
| Clause / grille / règle | Référence exacte, formulation, type, unité, assiette, conditions, exceptions, ancienneté, catégories et valeur éventuelle, dates et dépendances. Règles de cumul et incertitudes explicites. | « Salaire de base » ou « E1 » n'ont pas une signification universelle ; éviter doublons, conversion arbitraire et cycles d'assiette. |
| Dossier entreprise et salarié | Déclarations datées, documents privés, activité, établissements, choix de catégorie, sources et niveau de vérification ; historique des corrections. | L'utilisateur peut renseigner ses faits sans transformer une déclaration en certification ; minimisation et isolation par entreprise. |
| Décision explicable | Sujet, période, faits retenus/manquants, textes candidats, sources, décision humaine et justification, conflits et statut. | Produire « à vérifier » ou « données manquantes » au lieu de trancher par une hiérarchie simpliste ou une valeur par défaut. |
| Simulation et photographie | Scénario isolé, entrées fictives ou données autorisées, références immuables des versions et hypothèses, résultats horodatés séparés. | Un changement futur de règles ne modifie ni ancien bulletin ni résultat historique ; aucune écriture en paie depuis une simulation. |

Séparer les axes **qualité de la pièce**, **état de la version**, **applicabilité au cas**, **validation humaine** et **activation technique**. Une source officielle n'est pas automatiquement à jour ; une pièce signée ne démontre pas à elle seule qu'elle couvre l'entreprise ou la période.

## 4. Parcours de décision

1. Choisir pays et période, puis collecter les faits nécessaires sans deviner les dates ou l'identité du texte.
2. Lister les candidats : sources légales, conventions générales et de branche, accords d'établissement, décisions d'entreprise ; préserver les sources du contrat et les droits acquis.
3. Filtrer par périmètre et période **uniquement lorsqu'ils sont établis** ; les inconnus restent visibles. L'articulation juridique, la faveur et le cumul exigent une analyse par objet et contexte, pas `max(taux)` universel.
4. Restituer texte, raisons, divergences, source et action de vérification ; une décision documentée ne devient pas un calcul automatiquement.
5. Geler hypothèses et versions pour une simulation. Lors d'une future activation, prévoir un opt-in explicite, des comparaisons de résultats, un retour arrière et une photographie immuable ; toute modification de paie requiert validation séparée.

## 5. Sécurité et intégration proposées

- Référentiel public édité par rôle habilité, workflow brouillon → revue → publication, journal des changements ; publication d'une nouvelle version plutôt que réécriture silencieuse.
- Dossiers et pièces privées isolés par entreprise : contrôles serveur et RLS pour chaque lecture et écriture, vérification des droits de stockage et chemins signés de durée limitée. N'exposer aucune pièce privée dans le catalogue public ; règles exactes à auditer avant implémentation.
- Réutiliser le socle numérique, sa provenance et ses garde-fous lorsqu'ils sont adaptés. Les clauses qualitatives, périodes incertaines, grilles et périmètres nécessitent des extensions conçues séparément ; ne pas créer un deuxième barème concurrent branché implicitement.
- Accessibilité : libellés clairs, navigation clavier, focus visible, contraste, états non fondés sur la couleur seule ; associer drapeau et nom du pays. Les photos des salariés reconnus par ENCHECK seront affichées dans les vues qui présentent des employés, avec alternative si absentes.
- Pas de changement de la page Paie ou de l'onglet Préparation ; les interactions relatives aux variables restent en modale. La maquette illustre un espace distinct, à situer après validation.

## 6. Pilotes et vérifications indispensables

1. **EN NOUS fictive** : pas de convention propre déclarée ≠ absence de convention générale ou de branche. Avec faits incomplets, afficher les pistes et « à vérifier », sans minimum calculé.
2. **ABSU-CEP historique** : choix volontaire, période à partir du 01/01/2015 telle que transcrite, réserves sur validité, durée et grille ; simulation indépendante et sans écriture. Pas d'attribution à EN NOUS.
3. Presse : distinguer versions 2008 et 2017 non retrouvée ; banque : dates concurrentes non tranchées ; manutention : document à statut non établi ; manque d'annexe : calcul indisponible.
4. Tester plus tard isolation interentreprises, dates et correction rétroactive, conflits de source, doublons, indisponibilité des pièces et photographie historique. Limiter les tests exécutés au strict nécessaire pour la livraison effectivement construite.

## 7. Maquette et étapes suivantes

La [maquette proposée](maquettes/maquette-conventions-benin.png) montre l'entreprise fictive, le drapeau béninois, des statuts prudents, un accès aux sources et une simulation séparée. Elle est une image de discussion, non une preuve de fonctionnalité. La sélection d'une option ne vaut pas validation globale du parcours : demander confirmation avant de coder le frontend et proposer d'autres écrans utiles si nécessaire.

Étapes : poursuivre l'inventaire public ; valider la maquette et les parcours ; détailler schéma, accès et stratégie de migration non destructive ; construire le catalogue et les contrôles sans effet sur paie ; enfin simuler, photographier et activer progressivement seulement après vérifications et décision explicite. La date JO AMO et les avenants absents restent non confirmés.
