# B — raccordement paie au contrat applicatif gestes-v1

## Livraison

Branche : `arena/bfd9d01b-en-check`. Parent du correctif : `75955d2ceb62c58568258a9bfc6351b949c05eb9`. Dépendance serveur : `b3f0e0228e9f3fd9f58a8e11412fa4f29e79bab7` de A, migration `20261220000000_planning_gestes_contrat.sql`. Le patch B ne modifie et n'applique pas cette migration. A reste l'intégrateur unique ; ce candidat B n'est pas le SHA final combiné.

## Code fonctionnel

- `lectureGestesPaie.js` : RPC de lecture remplacée par `encheck_planning_gestes_lire`, contrat attendu `gestes-v1`. Validation stricte de `contrat`, `enterpriseId`, `employeeIds`, `debut`, `fin`, `complet === true`, `lignes` et des cases. Champs manquants, version inconnue, périmètre différent, doublons ou types invalides : refus. Lecture bornée à 63 dates et 500 salariés par appel ; général comparé entre lots.
- `sourcePaieCases.js` : suppression du sélecteur de recette et de l'ancien chargement de cases/affectations. Le chemin Planning ne lit ni `work_schedules` ni `employee_schedules`. Pauses réelles conservées via leur lecture contrôlée/comptée.
- `payrollService.js` : lecture préalable obligatoire de l'entreprise et du booléen `module_planning`. État absent/illisible : refus. Planning actif : RPC applicative uniquement, sans porte DEV/env/URL et sans repli. Planning explicitement désactivé : chemin historique strict conservé. Les anciennes options de recette sont refusées. Source chargée marquée avec son état et son contrat ; l'adaptateur et la relecture de fraîcheur les vérifient. Un appel direct au calcul muni d'une lecture Planning la consomme même sans ancien drapeau de recette. Résultat et bulletin portent `contratPlanning: gestes-v1`, pas le marqueur de recette.
- `FichesPaie.jsx` : le bouton réel appelle le chargeur de production avec trois arguments ; retrait de l'avis/porte/neutralisations de recette. Les anciens paramètres URL ne sélectionnent plus le contrat. Les gardes sur d'anciens objets explicitement marqués recette sont conservées par prudence.
- `recalculEntreprisesBjn.js` : l'ancien consommateur direct du calcul ne doit pas recalculer des bulletins remis avec le nouveau Planning. Refus explicite si `planningActif !== false`, avant construction des nouvelles lignes. Aucun déclencheur de recalcul ni écriture ajouté.

Aucun fichier fonctionnel Planning/Pointages, résolveur partagé ou `hoursCalculator.js` modifié dans ce correctif. Pas de changement de taux légaux. L'absence de décision sur un jour demandé reste bloquante ; `vide` ne devient pas repos et les types congé/pause autonome non calculables restent explicitement refusés.

## Tests exécutés après le dernier changement fonctionnel

**116 réussis, 3 TODO, 12 fichiers**, code 0 :

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npx vitest run src/services/__tests__/paieGestesSql.test.js src/services/__tests__/paieCasesSql.test.js src/services/__tests__/paieCases.test.js src/services/__tests__/lectureCasesPaie.test.js src/services/__tests__/sourcesPaieFiables.test.js src/services/__tests__/compatibilitePaieRefus.test.js src/pages/__tests__/FichesPaieCases.test.jsx src/services/__tests__/payrollService.test.js src/services/__tests__/hoursCalculator.test.js src/services/__tests__/rapportsDureePaie.test.jsx src/services/__tests__/recalculTauxEntrepriseId.test.js src/services/__tests__/paieLitSeuilsPointage.test.js
```

Les deux suites SQL paie utilisent désormais la migration applicative A, et non le stockage de préparation C. La fixture charge la vraie fonction `encheck_fiche_planning_autorise` depuis sa migration ; ses helpers d'identité/canal/MFA/permissions sont fictifs. Elle active uniquement l'entreprise fictive de sa base PGlite, puis utilise `SET LOCAL ROLE authenticated`. Pas de preuve Supabase Auth réelle revendiquée.

La dépendance SQL est lue depuis le fichier du résultat intégré quand il existe. Avant intégration, elle est lue depuis l'objet Git publié par A ; prérequis reproductible :

```sh
git fetch origin b3f0e0228e9f3fd9f58a8e11412fa4f29e79bab7
```

Couverture : lecture persistée puis second contexte de transport, résultat horaire/retard/bulletin avec fiscalité simulée, repos/retour général/vide, nuits et pauses réelles, corrections et invalidation d'aperçu, activation absente, état entreprise inconnu, réponse incomplète ou mauvaise version/périmètre, troncature de pointages, source amputée, aucun repli vers les grilles. Tests exécutés avec DEV=false. Deux tests supplémentaires refusent le recalcul de bulletins remis si l'état Planning est actif/inconnu.

Les trois TODO restants concernent les anciens accès serveur, chemins privilégiés et la compatibilité historique hors nouveau contrat ; ils restent sous responsabilité A/D et ne comptent pas comme des réussites.

Build après le dernier changement fonctionnel :

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npm run build
```

Code 0, `built in 27.27s`. Avertissements wrapper Supabase et taille des chunks conservés. Sorties : `preuves-agent-b-paie/production-gestes-v1-tests.txt` et `production-gestes-v1-build.txt`. Aucun `dist/` inclus au commit.

ESLint des nouveaux/petits fichiers affectés : réussi. Pour les deux grands fichiers, comparaison contre HEAD : `payrollService.js` 5 erreurs préexistantes ; `FichesPaie.jsx` 3 erreurs / 3 avertissements préexistants ; messages identiques. `git diff --check` réussi.

## Point de compatibilité à traiter par A avant activation/déploiement

Le contrat A renvoie la même erreur 42501 si l'activation est absente ou l'accès refusé. Il ne permet donc pas au client de prouver un état « historique autorisé » pour une entreprise ayant `module_planning=true` mais sans activation `gestes-v1`.

**Comportement du patch : dans ce cas la paie est bloquée explicitement, sans lecture historique de secours.** Pour `module_planning=false` vérifié, le chemin historique reste inchangé. Le registre vide ne provoque aucune activation, mais ce correctif ne doit pas être présenté comme assurant la continuité historique des entreprises Planning non activées. A doit régler ce comportement dans la stratégie de déploiement/contrat, pas en demandant à B de convertir un refus ambigu en succès vide.

La fraîcheur est contrôlée par relecture, pas par snapshot transactionnel global. La garantie RLS réelle et les anciens clients doivent être contre-vérifiés par D sur le SHA combiné. Aucun test de production, migration réelle, GRANT réel, activation réelle, recalcul de bulletin réel ou déploiement effectué.
