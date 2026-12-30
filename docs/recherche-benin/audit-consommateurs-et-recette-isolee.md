# Audit des consommateurs et recette isolée — liens multi-sources

> **Portée :** audit statique ciblé et tests locaux, sans migration/import de production et sans validation juridique. Il identifie les portes d’entrée et les limites actuelles; il ne certifie pas les règles candidates.

## Consommateurs examinés

| Zone | Comportement actuel | Conclusion |
|---|---|---|
| `src/services/baremeDuSocle.js` → `baremeAvecSocle` | Lit `encheck_socle_lignes_multi`, charge le catalogue pour écarter les sources non lisibles/abrogées et transmet les liens qualifiés de chaque ligne. | Sans lien explicite qualifié, la valeur du socle n’est pas appliquée; motif conservé dans `comparaisons[].liensSources`. Le legacy `source_id` n’est pas reconstitué en fondement. |
| `src/services/chargerDureeTravailPeriode.js` | Charge une fois par pays/date `lignesMulti`, puis évalue le fondement, l’article/version, la preuve et l’applicabilité pour chaque clé avant de donner une valeur à l’agrégateur. | Erreur RPC, lien absent ou statut incomplet donnent `null`, sans seuil légal inventé. |
| `src/pages/Planning.jsx` | Les alertes exigent maintenant des liens complets sur chaque clé de seuil via `lienRegleUtilisable`; elles n’acceptent plus la preuve agrégée du domaine. | Les candidats actuels (UUID non résolu, applicabilité à établir) ne permettent pas de déclencher ces alertes juridiques. |
| `src/components/ModaleCalculJour.jsx` | Exige désormais une preuve qualifiée par règle avant tout verdict; transmet les liens candidats individuels au panneau. | Affiche séparément les liens de règle et les sources globales du domaine comme contexte seulement. Avec les candidats actuels, le statut reste indisponible. |
| `PanneauDroit.jsx`, `ModaleAlertePlanning.jsx`, `ModaleDureePeriode.jsx` | Le panneau accepte maintenant une liste de liens par règle; les sources parentes du domaine sont visuellement qualifiées comme contexte. Les modales affichent les motifs individuels. | Les liens enregistrés réels s’affichent séparément des candidats de la fiche; aucune association absente n’est reconstituée. |
| `socleJuridique.js` | Ajoute `lignesMulti`, normalisation de `sources[]` et résolution stricte `(pays, sourceKey) → UUID`, incluant source supranationale non ambiguë. | Les sources inconnues/ambiguës/UUID non conforme donnent des codes explicites; pas de cast ni premier choix silencieux. |

Les consommateurs RH de repos/temps et les panneaux de droit ont été repérés par recherche de `preuveDuDomaine`, `sourcesDuDomaine`, `sourceFondeRegle`, `source_id`, `sourcesParCle`. Les consommateurs de calcul ont été adaptés là où une vérification de règle est faite; les panneaux d’information restent à mettre à jour lorsque les liens seront maintenus. Les modules hors du socle (pointages/paie) restent hors scope : leurs `source_id` non juridiques (estimation de pointage, bulletin) n’ont pas été touchés.

## Décisions de migration à conserver

1. **Proposition locale rédigée, non déployée :** `supabase/migrations/20261229090000_socle_regle_sources_multi.sql` ajoute la table de jointure `encheck_socle_regle_sources`, l’API additive de lecture `encheck_socle_lignes_multi` et les RPC super-admin `encheck_socle_regle_source_ecrire` / `..._desactiver`; l’ancienne RPC et son schéma restent compatibles. La migration ne convertit aucun lien historique.
2. Contrat par association : UUID source FK, rôle (`fondement`, `corroboration`, `contexte`), article, version, support et portée, applicabilité et champs enrichis (type de support, indépendance éditoriale, statut/période de version, état d’examen des avenants/abrogations, revue humaine avec auteur/date/portée). Les valeurs par défaut sont inconnues/non revues; elles ne qualifient pas le lien pour calcul.
3. L’intégrité relationnelle contrôle le FK, le pays (source nationale égale au pays de la règle; source supranationale admise seulement si nature `SUPRANATIONAL`) et unicité de l’association. Les clés lisibles doivent être résolues dans le catalogue côté service (`resoudreSourceUuid`), zéro ou plusieurs résultats renvoient un code d’erreur, jamais un UUID deviné.
4. La nouvelle RPC retourne `sources` JSON ordonné par rôle/clé/article et garde le legacy `source_id` à part pour compatibilité. Les anciennes règles ayant seulement un `source_id` ont `sources: []`; la projection ne les promeut pas implicitement en fondement applicable. L’accès lecture suit `encheck_lecteur_du_socle`; l’écriture est réservée au super-admin par RPC, résout la clé dans le catalogue, journalise chaque création/modification, et permet désactivation/reactivation auditée.
5. Les consommateurs de temps/Planning vérifient désormais le lien sur chaque règle, et non la preuve agrégée du domaine. Avec les candidats actuels (UUID non résolu et applicabilité `a_etablir`), ils ne déclenchent pas d’alerte/retenue de seuil juridiquement présentée comme vérifiée.
6. Ne pas déployer sur Supabase `main`, ne pas importer les 42 candidats, ne pas toucher les données clients. Tout déploiement futur nécessite approbation explicite, sauvegarde/rollback, revue SQL/RLS et preuve de recette isolée.

## Recette locale déjà disponible et exécutée

Les tests SQL utilisent **PGlite en mémoire** et appliquent les migrations à une base jetable créée par le test. Aucun URL/identifiant de Supabase distant n’est utilisé par ces fichiers.

Commande exécutée :

```bash
npx vitest run \
  src/services/__tests__/socleJuridiqueSql.test.js \
  src/services/__tests__/socleLectureEntrepriseSql.test.js
```

La suite SQL PGlite applique également la migration multi-source locale et vérifie écriture, upsert, audit, désactivation/réactivation, sources absentes/ambiguës, incohérences de pays, erreurs de métadonnées, droits super-admin et projection des champs enrichis (les inconnues restent explicitement inconnues/non revues). Dernière exécution ciblée après enrichissement du contrat : **165 tests réussis sur 8 fichiers**. ESLint ciblé n’a aucune erreur (avertissements hooks/fast-refresh dans les fichiers concernés); le build Vite passe avec avertissements de dépendances existants. Les migrations ne sont exécutées que dans les bases PGlite jetables des tests. Recette cible pour les suites ultérieures :

1. PGlite neuf pour chaque suite; appliquer uniquement migrations ciblées dans l’ordre; aucune variable/URL Supabase distante.
2. Insérer des sources et règles factices dans le bac; vérifier source FK invalide, mauvais pays, association manquante/dupliquée, liens multi-rôles, périodes chevauchantes et droits RLS par rôles.
3. Vérifier que la RPC lit toutes les associations et garde leur ordre/rôle; valider fail-closed du moteur avec sources absentes, ambiguës, corroboration seule, fondements multiples, version/preuve/applicabilité inconnues et conflit.
4. Vérifier non-régression des calculs existants et que panne RPC reste distincte d’un socle vide. Effacer le bac en fin de test; aucun seed ni export vers une base partagée.
5. Avant toute recette sur un vrai projet Supabase, provisionner un projet explicitement isolé/staging et obtenir l’accord explicite; l’environnement connecté actuel n’est pas ciblé par cette passe.

## État du chantier

- Le fail-closed du calcul HS consomme désormais la RPC multi-sources; le service mono-source hérité ne promeut pas ses règles. L’agrégateur de durée lit les liens par clé.
- Planning n’utilise plus l’ancienne preuve globale du domaine : il exige pour chaque seuil un lien explicite complet. La fiche actuelle ne les qualifie pas encore (UUID non résolu/applicabilité à établir), donc ces alertes de conformité restent indisponibles jusqu’à qualification des liens. Les panneaux restent des surfaces de présentation, pas des validations juridiques.
- L’interface interne peut maintenant ajouter, mettre à jour (même identité de lien) ou désactiver un lien avec motif; la base résout la clé source et garde la trace d’audit. Des liens dont article/version/proof/applicabilité sont inconnus peuvent être consignés mais restent bloqués dans les calculs.
- Revue du propriétaire du socle non obtenue dans cette passe : la proposition est relue techniquement et exercée localement, mais reste non approuvée pour déploiement. Les candidats documentaires ne sont pas importés; aucune conclusion juridique n’est tirée.
