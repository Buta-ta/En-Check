# B — raccordement du calcul paie au format de lecture publié par C

## Livraison de code

Branche de session courante : `arena/bfd9d01b-en-check`, créée depuis `28322a3ef751af8bec18ff15faba8681093926d7`.

Le socle B déjà publié (`5ea85b68d62a4f9268ad94380fa883634d77e576`) a été incorporé sans conflit dans cette branche, sous le merge local `28119948e51c8507fbce47d169f5e7c3a6d2a622`. Le correctif de raccordement est un commit séparé au-dessus de ce socle : A doit reprendre ce correctif seul sur sa branche contenant déjà les lots précédents, pas considérer cette branche comme le SHA final intégré.

Contrat lu : RPC C `encheck_gestes_lire_preparation`, format publié à `1df01dd52fbac5dcdd71373631e5e2b771a94122` (`supabase/preparations/planning/gestes_partages_isoles.sql`). Ce contrat reste expérimental, pas une nouvelle migration du produit. Aucun fichier de C n'est modifié ou recopié dans le patch B.

## Changements fonctionnels

- `src/services/lectureGestesPaie.js` : lecture bornée de la RPC C, validation stricte entreprise/salariés/dates/révisions/types, rejet des doublons, comparaison du général entre lots. Adaptation en plans quotidiens sans lecture historique. Formats inconnus (y compris ajout d'un état/version non pris en charge) refusés.
- `src/services/sourcePaieCases.js` : branche explicite vers cette lecture ; aucune lecture `employee_schedules` ni relation imbriquée `work_schedules` dans cette branche. Les pauses réelles conservent la lecture contrôlée et comptée existante.
- `src/services/payrollService.js` : contrat `gestes-preparation-v1` admis uniquement DEV + variable privée + option de recette. Aucun appel à `FeatureService.loadSchedules` dans cette branche. Contrat inconnu/Planning désactivé/source amputée refusés. Le contrôle de fraîcheur relit le même contrat, jamais le chargeur historique.
- `src/services/calculPaieCases.js` : branche de plans C vers le moteur journalier existant ; refuse une injection de grilles/affectations historiques. Aucun changement de `hoursCalculator.js` ni des fonctions de A.
- `src/pages/FichesPaie.jsx` : le vrai bouton de calcul transmet le contrat sélectionné au chargeur. Aucun nouveau bouton, style ou changement visuel.

En recette privée uniquement, sur la page paie existante : `?recetteCases=1&contratPaie=gestes-preparation-v1`, avec `VITE_RECETTE_CASES_PLANNING=true`. Ne pas utiliser avec une base métier. La remise et les exports restent bloqués par les protections déjà livrées. Le build de production refuse ce contrat.

Le mode sans ce paramètre reste le chemin antérieur ; ce patch n'est pas la garde serveur globale capable de bloquer d'anciens clients.

### Sémantique du candidat

- Personnelle datée prioritaire sur générale datée ; retour général vers une générale explicitement présente.
- Pas de grille/affectation historique implicite dans ce contrat expérimental. Une source héritée n'est ni lue ni présumée compatible. La migration des consommateurs historiques/leur priorité complète dans le produit reste dépendante du contrat serveur réel A/C.
- Horaire/repos consommés ; jour de la période sans décision explicite : calcul refusé, même sans pointage. Les repos doivent être explicites. Les marges nocturnes sans activité peuvent ne pas avoir de créneau.
- `vide` masque le général ; du travail pointé sur ce vide bloque le calcul au lieu de devenir zéro minute payée.
- `conge` et `pause_autonome` sélectionnés bloquent explicitement le calcul, conformément à l'accord B : ils ne deviennent ni absence approuvée ni pause réelle.
- La pause prévue contribue au seuil de planning ; seule une pause réelle retenue est déduite du travail.
- Aucun recalcul/écriture de bulletin établi, aucune modification de barème légal.

## Tests et résultats observés

Après le dernier changement fonctionnel : **99 tests réussis, 6 TODO, 10 fichiers**, code 0.

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npx vitest run src/services/__tests__/paieGestesSql.test.js src/services/__tests__/paieCasesSql.test.js src/services/__tests__/paieCases.test.js src/services/__tests__/lectureCasesPaie.test.js src/services/__tests__/sourcesPaieFiables.test.js src/services/__tests__/compatibilitePaieRefus.test.js src/pages/__tests__/FichesPaieCases.test.jsx src/services/__tests__/payrollService.test.js src/services/__tests__/hoursCalculator.test.js src/services/__tests__/rapportsDureePaie.test.jsx
```

Nouveaux scénarios : `paieGestesSql.test.js` (18 tests) et deux tests ajoutés à `FichesPaieCases.test.jsx` (4 tests au total).

La fixture PGlite exécute le véritable SQL préparatoire C, écrit avec sa RPC puis relit avec un second client de transport fictif. Elle utilise des helpers d'identité/autorisation fictifs, pas Supabase Auth/RLS. Si le fichier SQL C est présent dans le candidat intégré, le test l'utilise ; sinon il utilise l'objet Git publié. Pour ce dernier mode, prérequis local explicite :

```sh
git fetch origin 1df01dd52fbac5dcdd71373631e5e2b771a94122
```

Les tests prouvent notamment :
- 480 minutes, 15 minutes de retard et provenance personnelle à partir de la valeur persistée C ; transmission au vrai `buildPayrollSlip` donnant brut/net 8 000 à 1 000/heure avec fiscalité simulée ;
- relecture après correction, invalidation de l'ancien aperçu sans écriture de bulletin ;
- retour général, vide qui masque le général, congé/pause autonome refusés ;
- nuit avec 480 minutes sans pause réelle et 420 avec une heure de pause pointée, même si une pause est prévue ;
- refus réseau/RPC, état ou format inconnu, marqueur incomplet, doublons/types inconnus, jour manquant, troncature de pointages, source amputée et tentative de repli historique ;
- la page réelle transmet le contrat au chargeur et n'affiche aucun aperçu quand celui-ci refuse. Dans ces tests de page, les services sont simulés ; ce n'est pas une preuve navigateur du parcours Planning complet.

Les six TODO de compatibilité serveur antérieurs restent ouverts et ne sont pas comptés comme des réussites.

Build exécuté après le dernier changement fonctionnel :

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npm run build
```

Résultat : code 0, `built in 26.40s`. Avertissements du wrapper Supabase et taille des chunks conservés dans la sortie. ESLint des nouveaux services/tests et des petits services B affectés réussi ; `git diff --check` réussi. Pas de nettoyage des erreurs préexistantes des grands fichiers.

Sorties : `docs/audits/preuves-agent-b-paie/raccordement-c-tests.txt` et `raccordement-c-build.txt` (normalisation ANSI/blancs uniquement).

## Limites exactes pour A/D

1. La réponse C publiée contient seulement `enterpriseId` et `lignes`. Elle ne certifie ni un état serveur versionné, ni un total indépendant permettant de détecter toute omission silencieuse de ligne. Le candidat refuse les erreurs et incohérences détectables ; il ne démontre pas la détection d'une case personnelle masquée si un général valide reste visible. Cette garantie exige le mécanisme serveur A/C et la contre-vérification de D.
2. Ce patch consomme le stockage expérimental publié par C. Il ne prétend pas que ce stockage est déjà celui de la page Planning produit, et ne raccorde pas la page de C à sa place. Si C publie un autre contrat/stockage pour le candidat réel, l'adaptateur doit être ajusté et retesté sur le SHA commun.
3. Relecture de fraîcheur non transactionnelle à l'échelle du lot paie. Aucun résultat Auth/RLS réel, propriétaire SQL ou exclusion des anciens clients/hors-ligne revendiqué.
4. Le test SQL utilise deux contextes de transport sur la même base PGlite, pas deux sessions Supabase indépendantes. Aucun test tablette/navigateur métier.
5. A reste intégrateur unique. Il doit réunir les commits, publier le SHA commun et exécuter les tests ciblés/build ; D contre-vérifie ce résultat combiné. Les tests ci-dessus portent sur le candidat B et la préparation C publiée, pas sur un nouveau SHA intégré A/B/C.

Aucun SQL, GRANT, déploiement, activation ou test métier de production effectué.
