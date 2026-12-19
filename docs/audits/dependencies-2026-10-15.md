# Revue ciblée des dépendances

- **Date :** 2026-10-15 (UTC)
- **Branche :** `arena/bfd9d01b-en-check`
- **Manifestes :** `package.json` et `package-lock.json`

## Résultat

Les mises à jour compatibles ont été appliquées **au lockfile seulement**, sans `npm audit fix`, sans option `--force` et sans changement des plages déclarées dans `package.json`.

| Audit npm | Avant | Après |
|---|---:|---:|
| Tous les environnements | 20 (1 faible, 9 modérées, 8 élevées, 2 critiques) | 5 (0 faible, 4 modérées, 1 élevée, 0 critique) |
| Dépendances de production (`--omit=dev`) | 5 élevées, 0 critique | 1 élevée, 0 critique |

Les versions verrouillées ont été relevées dans leurs plages existantes, notamment : Vite `7.3.6 → 7.3.8`, React Router DOM `7.18.4 → 7.18.8`, Vitest et ses paquets `@vitest/*` `4.1.11 → 4.1.12`, `cross-spawn` `7.0.6 → 7.1.2`, `dompurify` `3.4.16 → 3.5.1`, `ws` `8.22.0 → 8.23.4`, `brace-expansion` `1.1.12 → 1.1.22`, `fast-uri` `3.1.8 → 3.1.9`, `semver` `6.3.1 → 6.3.2`, `serialize-javascript` `7.1.2 → 7.1.5`, `source-map-js` `1.2.1 → 1.3.0`, `terser` `5.44.1 → 5.51.4` et `zod` `4.2.1 → 4.6.7`.

`npm update --save=false` sous npm `10.9.8` échouait dans Arborist (`Cannot read properties of null (reading 'edgesOut')`). La même opération ciblée a réussi avec npm `12.2.3`; `npm ci` sous l’environnement npm du projet réinstalle ensuite le lockfile sans erreur (**610 paquets ajoutés**, audit reproduisant 5 avis). `package.json` est inchangé.

## Avis restants

### Production — `xlsx@0.18.5` (élevé, sans correctif npm déclaré)

Les avis npm restants portent sur la pollution de prototype et le ReDoS de SheetJS. `xlsx` est une dépendance directe de production : `src/pages/FichesPaie.jsx` l’utilise pour importer des classeurs et exporter des feuilles; `src/components/ImporterPointages.jsx` l’utilise pour lire les fichiers `.xls`/`.xlsx` fournis par l’utilisateur. La version publiée sous le nom officiel `xlsx` sur le registre consulté reste `0.18.5`, et `npm audit` indique `fixAvailable: false`.

Un paquet tiers `@keep-lts/xlsx@0.18.6` se présente comme un backport drop-in, mais il est explicitement non affilié à SheetJS et sa provenance n’a pas été suffisamment vérifiée pour être adopté ici. Les métadonnées du registre pointent vers `keep-lts/keep-lts`; les métadonnées GitHub inspectées ne déclarent pas de licence, indiquent zéro étoile et une date de dernier push postérieure à la date de cette revue. Cela ne démontre pas que le paquet est malveillant; cela ne suffit simplement pas à en faire un correctif de confiance. Aucun remplacement par une autre bibliothèque n’a été fait : il faudrait valider la compatibilité `.xls`/`.xlsx`, l’import, l’export et les cas métier avant de modifier le parseur.

**Risque résiduel à traiter :** le parseur est exposé à des fichiers importés côté navigateur. Les mises à jour d’autres paquets ne corrigent pas cet avis élevé. Une décision ultérieure devra sélectionner une distribution SheetJS de provenance vérifiable ou une alternative maintenue, puis ajouter des tests de compatibilité et de fichiers malformés. Une limite de taille/durée d’import peut réduire l’impact opérationnel, mais ne remplace pas le correctif du parseur.

### Développement — chaîne PWA/Workbox (quatre avis modérés)

`vite-plugin-pwa@1.2.0` reste dans `devDependencies`; son graphe inclut `workbox-build@7.4.1`, `glob@11.1.0` et `minimatch@10.2.6`. Les quatre avis restants (PWA, Workbox, glob et minimatch) sont donc des avis de l’environnement de build, pas de l’audit `--omit=dev`.

`npm audit` propose de revenir à `vite-plugin-pwa@1.1.0`, downgrade signalé comme majeur, pour sortir de ce graphe Workbox. Cette baisse n’a pas été imposée : le PWA actuel construit bien le service worker, et ce changement nécessite une revue de compatibilité/diff. Aucun override de version majeure pour `glob`/`minimatch` n’a été ajouté.

## Validation après mise à jour

- `npm ci` : réussi; lockfile réinstallable.
- `npm test -- --reporter=dot` : **583 fichiers, 7 602 réussis, 1 échec attendu**, code de sortie 0.
- `npm run build` : réussi; avertissements Vite/Rollup déjà présents sur exports, imports mixtes et taille des bundles.

## Décision

Le verrouillage des vulnérabilités critiques/élevées corrigeables dans les plages existantes a été actualisé sans mise à jour majeure automatique. Il reste **un avis élevé de production (`xlsx`)** et **quatre avis modérés de build PWA/Workbox**. Les laisser visibles et documentés est préférable à adopter un fork non validé ou à downgrader automatiquement le plugin. Aucun artefact de dépendances non vérifiées n’a été ajouté au projet.
