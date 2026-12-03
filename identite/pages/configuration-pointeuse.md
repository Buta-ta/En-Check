# Fiche de page — Configuration pointeuse

## Identité et références

- Route : `/configuration-pointeuse`. Page existante et ses quatre vues ; l'ancienne route `/pointeuses` y redirige.
- Instruction : garder les fonctions, appliquer brut adouci / double feutre, retirer les raccourcis et la bascule de thème du contenu, ajouter la sidebar et son rail avec photos des entreprises.
- Référence de composition : seconde maquette choisie `maquettes/configuration-pointeuse-bogolan.png` (locale, hors dépôt). Elle dessine par erreur des raccourcis et des vues simultanées : les instructions explicites et les onglets existants prévalent.
- Le bloc de titre est cerclé de bogolan comme Rémunérations : `src/pages/Remunerations.css` et ses images de tissu horizontal et vertical. Pas de bande supérieure séparée ; le bandeau de pied Korhogo existant est conservé.
- Coque : `CoqueAdmin`, `SidebarUnique`, `sectionsNavAdmin` et `SelecteurEntreprise` ; logos à partir de `logo_url` par `PhotoSignee`.
- Références : `identite/CHARTE.md`, `identite/CARTE-POST-IT.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `docs/design/refonte-configuration-pointeuse.png`.

## Structure

1. Rail et registre partagés ; thème global et déconnexion dans la barre.
2. Cartouche titre et état machines, encadré de tissu bogolan sur quatre bords.
3. Contexte de l'entreprise, quatre chiffres, avertissement de fuseau, sommaire des quatre vues et actualisation.
4. Une seule vue à la fois : pointeuses, journal, poste ou temps de travail. Conserver les actions, états, dialogues, clés et seuils existants.
5. Bandeau Korhogo de pied conservé.

## Formes, mesures et interdits

- Feuilles et éléments actifs au trait d'encre, ombre dure et double feutre ; champs cadrés, boutons plein et contour, badges avec état nommé.
- Couleurs, typographie, espacements et rayons issus des jetons de `src/styles/tokens.css`. Aucun flou ni couleur ajoutée à la main.
- Pas de raccourcis, pas de commande de thème locale ; pas de bande bogolan séparée ; ne pas remplacer le métier par les exemples de la maquette.
- Logo réel public ou signé, initiale si absent ou invalide ; respecter les périmètres et refuser une vue consolidée pour les opérations qui exigent une entreprise.
- Défilement mobile et navigation clavier utilisables ; préserver les états chargement, erreur, vide et les quatre vues.

## Vérification

- À exécuter : tests des quatre vues et des opérations, interaction rail/logo/changement d'entreprise/déconnexion, build, lint, audit de charte.
- Captures réelles en clair et sombre à 1440 px et contrôle mobile : en attente ; pas de note visuelle avant revue.

- Résultat : 222 fichiers / 3 198 tests réussis, build réussi, lint gate
  sans erreur (7 avertissements préexistants). Audit strict global non conforme :
  C1 4 223 couleurs, C9 117 ombres, C10 307 rayons ; C2 et C6 passent.
  Les résultats ne constituent pas une revue visuelle.
- DÉR-06 : la confirmation de suppression conserve ses trois actions métier,
  dans l'attente d'un arbitrage sur la limite des deux boutons de D-020.
- Revue des captures clair/sombre à 1440 px et mobile : non réalisée ; le
  tentative de navigateur de la passe précédente bloquée par les bibliothèques
  système NSS manquantes.
- Après synchronisation de `main` : 223 fichiers / 3 213 tests réussis ; build
  et lint gate réussis (7 avertissements préexistants). Audit strict : C1, C9
  et C10 restent non conformes à l'échelle du dépôt ; captures toujours absentes.
