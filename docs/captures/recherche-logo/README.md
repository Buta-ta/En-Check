# Recherche intelligente accessible par les logos de navigation

Recette du 15 octobre 2026, montage isolé des vrais composants `SidebarUnique`,
`CoqueAdmin`, `RegistreEntreprise`, `AssistantSearchProvider`, `AssistantDock`.
Données de démonstration, aucun compte réel, aucune requête métier/IA.
Ce n'est pas une recette d'authentification, RLS ou déploiement en production.

## Captures

Pour chaque format, `repos` = navigation repliée, aucun dock permanent ;
`ouvert` = logo activé, saisie focalisée et brouillon renseigné.

- `light-1440-*.png`, `dark-1440-*.png` : 1440 × 1000.
- `light-390-*.png` : 390 × 844.
- `dark-320-*.png` : 320 × 740.
- `recette.json` : erreurs JavaScript, débordement horizontal et contrôles
  d'interaction de chaque format.

## Contrôles effectués dans Chromium

- Logo du rail disponible avec entreprise choisie et navigation repliée,
  y compris à 320 et 390 px ; le sélecteur d'entreprise reste distinct.
- Entrée ouvre directement le dialogue et focalise la saisie.
- Échap ferme et rend le focus au logo ; Espace rouvre, brouillon conservé.
- Logo du dialogue : retour à la saisie, sans fermer ni effacer.
- Fermeture puis Ctrl K, Nouvelle discussion : saisie effacée explicitement.
- Aucun dock ou espace réservé dans le DOM au repos.
- Aucun débordement horizontal, aucune erreur JavaScript.
- Saisie dans l'écran aux dimensions capturées. Le redimensionnement du
  viewport visuel par un clavier est testé séparément avec un viewport simulé
  en test DOM ; aucun clavier iOS/Android physique n'a été testé.

## Vérifications automatisées

417 tests réussis dans 22 fichiers : accès par logo, navigation/en-têtes,
conversation, identité de marque, régressions Jours fériés et ajout BJ.
Compilation Vite/PWA réussie ; `git diff --check` réussi.

Lint comparé à HEAD sur les fichiers JS/JSX modifiés/nouveaux : aucune nouvelle
erreur ni aucun nouvel avertissement. Restent 12 erreurs préexistantes dans
PausesAfroTechSections (7), RetardsPresentation (2), SidebarRail (1),
PaieFiscalite (2). Les nouveaux composants, hooks et le contrôleur AssistantDock
passent leur lint ciblé.

Audit charte strict global exécuté : NON CONFORME, 2 conformes / 3 écarts /
7 manuels / 3 non applicables. Ce résultat n'est pas présenté comme une
certification graphique globale. La livraison ne redessine pas le dialogue
hérité ni les composants de page existants.
