# Fiche de page — Mon entreprise

## Identité et périmètre

- Route : `/mon-entreprise`. Page existante, à conserver : seule l'intégration de la sidebar et de son rail communs est demandée.
- Références de la page existante : `maquettes/choix-mon-entreprise.png`, `maquettes/choix-mon-entreprise-retour.png`, `src/pages/MonEntreprise.css`, décisions entérinées du 24/11/2026 dans `identite/DECISIONS-ENTERINEES.md`.
- Références communes : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, `CoqueAdmin`, `SidebarUnique` et `sectionsNavAdmin`.
- La feuille existante, son motif bogolan, sa flèche retour, ses blocs, son contenu et son habillage ne sont pas redessinés. Les thèmes clair et sombre sont pilotés par l'action commune du rail.

## Structure et comportement à préserver

1. Coque partagée : sidebar enfant direct de la coque, rail d'entreprise, registre de navigation et actions communes de thème et de déconnexion.
2. Feuille existante : bande de motif, retour, titre, sélecteur existant du super-administrateur et identité en lecture seule.
3. Règles de temps de travail : valeurs et origines, édition avec confirmation et aperçu d'impact, historique des versions et date d'effet calculée au lundi dans le fuseau de l'entreprise.
4. Modèle proposé, jamais appliqué sans confirmation, et pied avec dernière écriture.
5. Les deux sélecteurs reflètent la même entreprise ; pas de vue consolidée pour une feuille de règles d'entreprise. Un administrateur ordinaire conserve son périmètre, le super-administrateur choisit une entreprise de la liste. Les logos et les liens selon modules passent par les composants communs.
6. Un changement de périmètre est refusé pendant une écriture et demande confirmation avant d'abandonner une édition ; les résultats tardifs de l'ancien périmètre ne doivent pas contaminer le nouveau.

## Formes et interdits

- Conserver les formes, mesures, couleurs à jetons et états de la feuille déjà validée ; aucun nouveau CSS de page ni nouvelle variante visuelle.
- Ne pas modifier les règles métier, les droits, la confirmation du modèle, le calcul de date, les sources de données ou la navigation de retour pour les réinventer.
- Ne pas employer la seule couleur pour communiquer un statut ; ne pas inventer de valeur légale ou appliquer un modèle automatiquement.

## Recette

- La sidebar et son rail apparaissent sur la page normale et en accès refusé ; la feuille et le retour restent présents.
- Les actions communes fonctionnent ; les sections tiennent compte du rôle et des modules.
- Le choix d'entreprise est cohérent entre rail et feuille et ne permet pas d'écrire sur le mauvais périmètre.
- Les états métier existants et les permissions restent couverts par les tests.
- Les deux thèmes et l'adaptation mobile doivent être vérifiés visuellement sans altérer la feuille existante.

## Résultat et portes

- La fiche a été rédigée après le début des modifications : elle n'avait pas été lue avant code.
- Tests ciblés : 23 réussis. Suite complète : 228 fichiers, 3 279 tests réussis. Build Vite réussi avec variables Supabase fictives.
- Porte lint CI : 0 erreur, 7 avertissements existants.
- Audit strict de la charte : non conforme à l'échelle du dépôt (C1, C9 et C10 en écart ; C2 et C6 conformes). Ce travail ne modifie pas le CSS de la page.
- Captures réelles clair et sombre à 1440 px : non réalisées, navigateur système indisponible. La revue visuelle et les portes de fusion du protocole restent à faire ; aucune conformité visuelle n'est déclarée.
- Dérogation : aucune nouvelle dérogation demandée pour cette intégration.
