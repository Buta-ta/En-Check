# Agent B — intégration locale paie / cases datées

## État

Lot implémenté localement sur `arena/417b08ec-en-check`. Publication du lot B sur sa branche de session autorisée par l’utilisateur. Aucun déploiement, aucune activation, aucune écriture métier en production. Le SHA livré et le résultat du push sont communiqués dans le compte rendu de livraison, après exécution effective. Ce rapport n'est pas une certification de l'intégration des quatre agents.

## Périmètre livré

- `casesPaie.js` : lecture bornée et complète des cases partagées, dates et périmètre salarié/entreprise ; priorité personnelle datée → affectation individuelle historique active → générale datée → grille générale historique. Le retour général ignore l'individuel ; le repos explicite est conservé.
- `sourcePaieCases.js` : fenêtre de lecture locale à l'entreprise couvrant les nuits, affectations et pauses contrôlées, porte privée DEV + variable `VITE_RECETTE_CASES_PLANNING=true` + `?recetteCases=1`.
- `calculPaieCases.js` : adaptation journalière vers le résolveur existant, pauses réelles, absence de fermeture virtuelle, refus des sessions ouvertes/ambiguës et des sources nécessaires invalides.
- `hoursCalculator.js` : uniquement import et `construirePlanningsParJour`. Fonctions de résolution Pointages/auto-close de l'agent A inchangées.
- `payrollService.js` : `loadPayrollSourceData`, nouvel adaptateur `calculerDepuisSourcePaie`, contrôle `verifierPlanningPaieSource`, branche datée de `getEmployeeEnCheckData`, propagation du marqueur de recette dans `buildPayrollSlip`, y compris son résultat de secours fiscal.
- `FichesPaie.jsx` : chargement et calcul via l'adaptateur unique, relecture des sources avant affichage ; avis de recette ; initialisation des modèles et remise automatique neutralisées dans ce contexte ; remise individuelle/collective et exports PDF/Excel bloqués pour les aperçus de recette.

Les contrats partagés gelés, les fichiers Planning/UI de C et la préparation SQL de A ne sont pas modifiés. Pas de changement de barème légal ni de réécriture automatique des bulletins établis. Le parcours historique demeure celui par défaut ; la porte privée est fausse dans un build de production.

## Vérifications exécutées

- Régression élargie paie/Pointages/horaires/heures complémentaires : **785 tests réussis, 53 fichiers**. Inclut explicitement `lectureCasesPaie.test.js`.
- Après le dernier verrouillage des exports : **20 tests réussis, 2 fichiers** (`FichesPaieCases` et `rapportsDureePaie`). Le test de la vraie page vérifie notamment qu'un clic PDF de recette ne lance pas la génération PDF.
- Dernier build `npm run build` : **réussi**, avec variables Supabase factices ; avertissement de taille des chunks.
- ESLint des sept nouveaux fichiers de code/tests : **réussi**. Les trois fichiers existants modifiés ont des erreurs de lint préexistantes vérifiées contre HEAD : 13 erreurs et 3 avertissements au total ; aucun nettoyage hors périmètre entrepris.
- `git diff --check` : réussi.
- Tests de calcul : horaires différents par date, priorité individuelle/générale, retour général, repos, pauses, nuit et changement d'heure, corrections passées, erreurs fermées. Test de transmission de 420 minutes nettes vers un bulletin horaire à 1 000/heure : brut et net 7 000 avec fiscalité simulée (aucune validation fiscale revendiquée).
- Tests SQL : préparation réelle exécutée dans PGlite, écritures RPC puis relecture vers l'adaptateur paie ; transactions BEGIN/ROLLBACK isolent les scénarios. Transport Supabase simulé avec filtres de date/périmètre, comptage et erreurs.
- Tests page : composant réel `FichesPaie` monté en jsdom, services simulés ; transmission au calcul, relecture de fraîcheur et disparition de l'aperçu si source modifiée. Le clic d'un bouton d'envoi désactivé ne constitue pas une exécution du garde du gestionnaire.

## Limites et relais à D / intégrateur

1. PGlite + transport simulé ne prouvent ni Supabase Auth/RLS, ni rôles réels, ni deux navigateurs indépendants. Cette preuve reste à effectuer par D dans son environnement isolé, sur le résultat combiné A/B/C.
2. La relecture de fraîcheur n'est pas un snapshot transactionnel. Les seuils sont relus en mode forcé/base, mais certaines configurations existantes peuvent rester en cache. Cela ne convient pas encore à une activation de paie en production.
3. La recette reste réservée à l'aperçu ; la remise et les exports sont bloqués. Les protections ne sont pas un nouveau mécanisme global d'autorisation côté serveur.
4. Aucun test fonctionnel sur tablette ou données métier de production. Aucun compte réel activé. L'accord du fondateur et la validation de l'intégration restent nécessaires.
5. Pas d'extension « case vide » ni de modification du contrat partagé sans coordination avec A/C.

## Commande de régression utilisée

```sh
tests=$(find src -path '*__tests__*' -type f | grep -Ei '(paie|payroll|hoursCalculator|horaireCellule|PointagesCases|heuresComplementaires).*test')
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npx vitest run $tests src/services/__tests__/lectureCasesPaie.test.js
```

## Base Git et périmètre du commit

- Branche : `arena/417b08ec-en-check`.
- Base de création de la branche indiquée par Arena : `f45387030660a60164c6286ca8e55116416c7736` (ancêtre vérifié).
- Base effective du patch B / parent du commit de livraison : `3a6fc8dadd68cf540dda286276c75895f2541b92`, référence commune incorporée précédemment par fast-forward.
- Le commit ne contient que les trois fichiers fonctionnels modifiés, les sept nouveaux fichiers de code/tests listés ci-dessous, ce rapport et ses preuves. Les documents de coordination, de passation et l’enquête antérieure restent hors commit, sans être supprimés.

### Fichiers de code/tests du lot

```text
src/pages/FichesPaie.jsx
src/services/hoursCalculator.js
src/services/payrollService.js
src/services/casesPaie.js
src/services/calculPaieCases.js
src/services/sourcePaieCases.js
src/services/__tests__/paieCases.test.js
src/services/__tests__/paieCasesSql.test.js
src/services/__tests__/lectureCasesPaie.test.js
src/pages/__tests__/FichesPaieCases.test.jsx
```

## Preuves conservées et commandes exactes

Sorties stdout/stderr conservées dans `docs/audits/preuves-agent-b-paie/`, sans les séquences de couleur ANSI et avec espaces de fin de ligne/lignes vides finales normalisés ; aucune suppression des messages d’erreur attendus des tests. Les trois commandes ont terminé avec le code 0.

### Régression élargie : 785 tests / 53 fichiers

Commande dans la section précédente. Sortie : `regression-785.txt`. Liste des 53 fichiers effectivement exécutés : `fichiers-regression.txt`.

```text
Test Files  53 passed (53)
Tests       785 passed (785)
```

Cette exécution précède le dernier blocage PDF/Excel ; elle n’est pas présentée comme une réexécution intégrale après ce blocage.

### Ciblés après le blocage des exports : 20 tests / 2 fichiers

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npx vitest run src/pages/__tests__/FichesPaieCases.test.jsx src/services/__tests__/rapportsDureePaie.test.jsx
```

Sortie : `cibles-20.txt`.

```text
src/pages/__tests__/FichesPaieCases.test.jsx (2 tests)
src/services/__tests__/rapportsDureePaie.test.jsx (18 tests)
Test Files  2 passed (2)
Tests       20 passed (20)
```

### Build après le dernier changement fonctionnel

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npm run build
```

Sortie : `build.txt`.

```text
✓ built in 20.34s
PWA v1.2.0
mode      generateSW
precache  25 entries (10342.59 KiB)
```

Le build émet également des avertissements du wrapper Supabase (export `default`) et de taille des chunks ; ils sont conservés dans le journal. Les fichiers générés `dist/` ne sont pas inclus au commit. Les valeurs Supabase utilisées ci-dessus sont factices ; aucune connexion métier de production n’a été requise pour ces validations.
