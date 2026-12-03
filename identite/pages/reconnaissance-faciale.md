# Fiche de page — Reconnaissance faciale

## Identité et références

- Route `/reconnaissance-faciale` ; deux anciennes routes restent redirigées.
- Instruction : même traitement que Configuration pointeuse ; garder le métier, retirer les raccourcis et le thème local, intégrer sidebar et rail avec logos des entreprises, habiller brut adouci / double feutre.
- Première des deux maquettes retenue puis validée : `maquettes/reconnaissance-faciale-bogolan.png` (locale). Elle montre à tort des raccourcis : ils restent retirés selon la demande explicite.
- Bandeau de titre : bogolan tout autour, avec les mêmes deux images et la même géométrie que Rémunérations. Aucun bandeau de motif séparé en haut ni en bas, selon la dernière demande ; le blason reste.
- Références : `identite/CHARTE.md`, `identite/CARTE-POST-IT.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `docs/design/refonte-reconnaissance-faciale.png`, et `src/pages/Remunerations.css`.

## Structure et portée

1. Coque partagée, rail d'entreprise et registre de navigation ; seul le rail pilote le thème.
2. Cartouche de titre bogolan, contexte d'entreprise et quatre chiffres.
3. Deux onglets exclusifs : Enrôlements (recherche, filtres, photos, validation, refus, ré-enrôlement, suppression), Réglages (seuil, options et mode de pointage).
4. Aucun bandeau de motif en pied ; fenêtres existantes et états de chargement, vide et erreur conservés.
5. Le super-admin garde la vue consolidée pour les fiches et choisit une entreprise pour régler ; un admin ordinaire reste dans son périmètre. Un changement de périmètre ne réutilise ni fiches ni réglages périmés et prévient avant d'abandonner des modifications non enregistrées.

## Formes et interdits

- Contours et ombres franches, double passage de feutre ; couleurs, rayons et police issus des jetons de charte ; statuts écrits en toutes lettres.
- Boutons et champs de la maison, fiches et panneaux adaptés au mobile. Aucun raccourci, aucune bascule de thème locale, aucune donnée de maquette dans le produit.
- Photos d'entreprise par le composant partagé `SelecteurEntreprise` / `PhotoSignee`, photos d'employés inchangées ; repli en cas d'image absente ou invalide.
- Conserver tous les gestes biométriques, leurs droits, la confirmation de refus et les modèles de données sans exposition supplémentaire.

## Vérification

- Tests ciblés : 41 réussis, dont gestes métier, photos, rail, périmètres, réglages non enregistrés, opération en cours et réponses tardives.
- Suite complète : 223 fichiers / 3 220 tests réussis avant l’ajout du dernier test ciblé ; build réussi.
- Porte lint de CI : 0 erreur, 7 avertissements existants. Le lint complet du dépôt reste en échec (269 erreurs, 64 avertissements), dont une erreur `Icone` préexistante dans cette page.
- Audit de charte du dépôt : non conforme (C1, C9, C10 ; C2 et C6 conformes), dette globale. Pas de déclaration de conformité.
- Captures réelles clair et sombre à 1440 px et mobile : non réalisées, navigateur système indisponible. La revue visuelle prévue par le protocole reste à faire avant toute fusion.
