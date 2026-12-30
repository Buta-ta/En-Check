# Périmètre de travail — fiche pays, socle et conventions

Audit statique au 8 décembre 2026, sur le code de la branche de travail. Ce document est un état observé et une proposition d'interface entre chantiers, **pas une validation juridique**. La fiche pays est évolutive et peut être incomplète : une règle absente, une lecture partielle ou une indisponibilité ne sont pas la preuve qu'aucun droit ou texte n'existe.

## 1. Répartition des responsabilités

| Sujet | Chantier fiche pays / socle | Chantier conventions |
|---|---|---|
| Textes et données pays | L'autre IA maintient les fiches pays, les sources communes et leurs états de preuve, le socle juridique et leurs usages pays. | Ne modifie pas ces fichiers, données ou règles. Signale les lacunes et références pour examen ; ne transforme pas une proposition en règle pays. |
| Branche, accord d'établissement, document d'entreprise | Identifie au besoin le cadre pays et les liens juridiques généraux. | Inventorie les textes de branche et versions ; distingue accords d'établissement, sources publiques et documents privés ; traite champ, période, preuve et limites. |
| Profil déclaré | Ne déduit pas la convention applicable à partir du pays. | Gère les déclarations et dispositions de l'entreprise, distinctes des règles pays et des bulletins ; aucun choix ne vaut validation juridique. |
| Contrôle et simulation | Les calculs existants restent sous leur responsabilité, avec leurs conditions et leurs éventuels replis. | Produit des comparaisons séparées, explicites et sans écriture paie ; expose les données manquantes. Ne remplace pas le moteur pays. |
| Point de jonction | Les clés, sources, versions, états et droits existants doivent être vérifiés avant réutilisation. | Propose un contrat de lecture en coordination, sans modifier les fichiers partagés ni contourner les permissions. Une modification commune exige coordination et validation distinctes. |

Frontière de travail : ne pas modifier `src/data/pays/`, `src/lib/socleJuridique.js`, `src/lib/socleVersionne.js`, `src/lib/conformiteTempsTravail.js`, les services et migrations du socle, ni les moteurs et pages de paie de l'autre chantier. Cette liste n'est pas exhaustive : tout fichier partagé est traité comme à coordonner avant modification. En cas de divergence ou d'urgence, consigner le constat avec source et emplacement ; pas de correction silencieuse ni de copie qualifiée de vérité.

## 2. Carte des recouvrements constatés

| Objet | Fiche pays / socle ou parcours existant | Conventions : état observé | Décision prudente |
|---|---|---|---|
| CCT générale Bénin 2005 | `src/data/pays/bj.js`, source `cct_2005`, pointe vers la notice NATLEX ; lecture indiquée partielle, notamment art. 50, 63 et 66. | `src/lib/referentielConventions.js` référence une **autre copie**, une transcription WageIndicator, sous `bj-cct-2005-transcription`, avec ses limites. | Même instrument pressenti, mais supports, lectures et degrés de preuve distincts ; établir une relation documentaire, pas fusionner aveuglément les sources, ni affirmer qu'une lecture vaut pour l'autre. Vérifier versions et pièces signées. |
| Heures supplémentaires | `src/lib/conformiteTempsTravail.js` lit les obligations de la fiche pays ; `src/services/payrollService.js` utilise `baremeHebdomadaire(reglesPays(...))` dans son propre parcours. | `reperesConventions` cite l'art. 66 comme repère à vérifier ; `ConventionSimulation.jsx` l'examine dans un scénario fictif, sans montant. | Ne pas copier les taux, corriger la fiche ou modifier le calcul. Examiner les bases, périodes et contextes distincts avant toute comparaison. |
| Sources et barèmes versionnés | `src/services/baremeDuSocle.js` lit RPC et sources, puis confronte au barème pays ; en cas d'erreur il rend un résultat de repli signalé. | `src/services/referentielConventions.js` prévoit une lecture documentaire liée à `encheck_socle_sources`, sans repli statique. | Accès, fraîcheur et états doivent être vérifiés au moment du futur raccordement. Des commentaires anciens sur les droits ne suffisent pas à déterminer les politiques de production. Ne jamais considérer un échec d'accès comme une absence de règle. |
| Versions conventionnelles persistantes | Les migrations de préparation `20261230110000_conventions_referentiel_prepare.sql` et `20261230120000_conventions_import_premier_lot_prepare.sql` décrivent textes, versions, repères et liens de sources. | Elles ont été préparées, **non appliquées en production à la dernière vérification** ; la simulation publiée utilise l'inventaire statique, pas ces tables. | Ne pas lancer d'import ni présumer l'existence ou l'accessibilité des tables. Vérifier l'état effectif avant toute action ; coordonner les sources partagées. |
| Profil / documents | Les anciens champs textuels et parcours paie restent indépendants. | `enterprise_convention_profiles` conserve des déclarations successives ; le coffre `enterprise_convention_documents` et ses événements conservent des pièces et dates de revue. | Garder l'isolation entreprise, droits et MFA ; pas de conversion silencieuse en règle vérifiée. Suppression manuelle pas encore disponible. |
| ABSU-CEP | Le seul fait qu'une source figure dans un inventaire pays ne démontre pas son applicabilité à d'autres établissements. | Accord historique propre à ABSU-CEP ; scénario fictif explicitement séparé d'EN NOUS ; devenir non établi. | Ne pas importer sa grille comme générale et ne pas l'attribuer à une autre entreprise. |

Le dépôt contient des commentaires historiques parfois contradictoires : ils sont des indices, pas une garantie de comportement ou d'état de production. Les constats d'exécution exigent une vérification ciblée de l'appel effectif, des droits et de la version déployée. Cette note ne prétend pas inventorier toutes les pages ni tous les pays.

## 3. Contrat proposé pour une future lecture partagée

À convenir avec le chantier fiche pays **avant implémentation** :

1. Consommer en lecture seule une référence stable et sa version, son périmètre, son état, sa source exacte, sa période et sa date de connaissance lorsqu'ils existent. Conserver la distinction entre absence, inconnu, erreur d'accès et désaccord. Pas d'accès privilégié ni de repli silencieux.
2. Garder séparés : règle pays, disposition de branche, accord propre à l'entreprise, déclaration et hypothèse de simulation. Une référence à un texte ne prouve ni sa signature ni son application ; ne pas fusionner ou écraser des versions.
3. Une fiche pays incomplète ne bloque pas toute recherche documentaire, mais ne permet pas de conclure sur le droit manquant. Montrer « à vérifier » avec sa cause et son origine ; aucune valeur par défaut inventée.
4. Comparaison réelle : entrées minimales, isolation par entreprise, droits et MFA, période, sources et hypothèses visibles, aucun changement des dossiers, paramètres ou bulletins. Calcul chiffré uniquement lorsque les éléments et interprétations sont suffisamment établis et validés pour cet usage ; sinon résultat indéterminé.
5. En cas de mise à jour par l'autre chantier : relire la version et l'état lors d'une nouvelle simulation ; une photographie éventuelle doit conserver ses références historiques sans être présentée comme règle actuelle. Stockage et droits d'une telle photographie sont à concevoir séparément.
6. Une activation en paie n'est pas la simulation : elle exige un projet distinct, une validation juridique, une comparaison des impacts, une activation expresse traçable et un retour arrière. Ne pas supposer une règle universelle du taux le plus élevé.

## 4. Transmission au chantier fiche pays

À transmettre comme **constats, non demandes implicites de modification** :

- `cct_2005` / transcription `bj-cct-2005-transcription` : même instrument à rapprocher, supports et lectures distincts ; copie signée, évolution et applicabilité à vérifier.
- Heures supplémentaires : le chemin paie et le repère documentaire coexistent ; comparer les sources et périodes avant tout lien.
- Questions ouvertes : contrat de lecture des versions et états ; sémantique des droits ; mécanisme de signalement des lacunes et désaccords ; propriété des identifiants communs.

Cette note ne transmet aucun message automatiquement à une autre IA. La coordination effective et la validation du contrat restent à organiser.

## 5. Étapes restantes

Poursuivre les sources sectorielles sans modifier la fiche pays ; organiser la coordination sur les identifiants et le contrat de lecture ; concevoir les simulations réelles sans effet paie ; réaliser une suppression manuelle sécurisée après revue, sans purge automatique ; étendre aux autres pays après inventaire propre ; n'envisager la paie qu'après décision et validation séparées.
