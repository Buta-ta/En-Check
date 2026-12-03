# Fiche de page — Géopointage

## Identité et portée

- Route `/geopointage` ; les anciennes routes `/carte-temps-reel` et `/geofencing` restent des redirections. L'accès demeure autorisé si au moins l'un des modules carte ou géolocalisation est activé.
- Maquette : première des deux propositions retenue, `maquettes/geopointage-bogolan.png` (locale, hors dépôt). Les textes et données illustratifs ne sont pas des données métier.
- Même traitement que Configuration pointeuse et Reconnaissance faciale : brut adouci / double feutre, titre entouré de bogolan comme Rémunérations, blason Dogon conservé, pas de bandeau indépendant haut ou bas, pas de raccourcis ni de thème propre à la page ; coque, sidebar et rail partagés avec photos d'entreprise.
- Une seule page : contexte et cinq chiffres, filtres et carte Leaflet en direct avec légende et colonne des employés, puis gestion des zones. Préserver recherche, géolocalisation, fiches, création, modification, activation et suppression confirmée des zones avec conservation de l'historique.
- Le super-admin peut consulter toutes les entreprises mais une zone appartient à une seule ; l'admin ordinaire reste dans son périmètre. Ne pas mélanger cartes, zones ou actions lors d'un changement d'entreprise.

## Références et vérifications

- `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `identite/pages/configuration-pointeuse.md`, `docs/GEOPOINTAGE-PLATEAU-ET-ZONES.md`, `docs/design/refonte-geopointage.png`, `src/pages/Remunerations.css`.
- Tester les zones, la carte, les filtres, les permissions, le temps réel, le rail, les logos et les changements de périmètre asynchrones. Vérifier build et lint ; captures réelles clair/sombre/mobile à réaliser.

## Résultat des contrôles

- Suite complète : 228 fichiers / 3 263 tests réussis avant l'ajout des cinq derniers tests ciblés supplémentaires.
- Tests ciblés : 48 réussis, incluant filtres, fiche, création, modification, activation et suppression de zone, conservation des pointages, logos, périmètres et réponse tardive. Cartes et services simulés dans ces tests.
- Build réussi ; porte de lint du dépôt : 0 erreur et 7 avertissements préexistants.
- Audit de charte du dépôt : verdict non conforme aux contrôles C1, C9 et C10 ; C2 et C6 passent. Aucune conformité globale déclarée.
- Captures réelles et revue visuelle en clair, sombre et mobile non réalisées dans cet environnement ; elles restent nécessaires à la revue selon le protocole.

## Ajustement du registre des zones

- Première des deux maquettes retenue : `maquettes/geopointage-zones.png` (locale, hors dépôt). Titre et décompte hiérarchisés ; numéro, nom, coordonnées, rayon, états et actions distincts, réorganisés sur mobile.
- Les étiquettes de zone sur la carte et les lignes du registre ont des classes distinctes pour éviter les styles croisés. Les données, états vides et gestes métier restent inchangés.
- Vérification : 51 tests ciblés et 3 271 tests de la suite complète réussis ; build réussi ; porte lint sans erreur, 7 avertissements préexistants. Captures réelles et revue visuelle clair/sombre/mobile non réalisées.
