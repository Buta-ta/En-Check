# En-tête Employés : boutons compacts

Demande : réduire la date, Documents RH, Exporter et Ajouter une personne sans
agrandir le bloc. Modification limitée aux règles CSS locales de l’en-tête.
Aucun changement de titre, de pancarte, de motif, de libellé ou d’action métier.

- Hauteur/minimum communs : **36 px**, au lieu du minimum de 38 px.
- Marges horizontales : **12 px**, au lieu des 24 px hérités des boutons du kit.
- Texte : jeton bouton **9,5 px**, au lieu de 11 px ; espace icône/texte 4 px.
- Plus d’empilement forcé des actions ni de bouton d’ajout étiré à 100 % sous
  1024 px. Retour à la ligne naturel quand l’espace manque.

## Captures et mesures

Chromium, **markup de l’en-tête extrait de la page Employes.jsx**, composants de
pancarte et feuilles CSS réels. Noms, compteur et date de test ; aucune session
production. Comparaison avant/après sur les mêmes fontes et largeurs :

| Contrôle | Largeur avant | Après |
|---|---:|---:|
| Date | 168 px | 148 px |
| Documents RH | 174 px | 134 px |
| Exporter | 140 px | 104 px |
| Ajouter une personne (bureau) | 235 px | 188 px |

Les cinq captures montrent le résultat : 1440 px clair/sombre, puis 1180, 1024
et 390 px en clair. Aucun débordement horizontal, aucune erreur JavaScript.
À 1024 px, l’en-tête isolé passe de **396 à 348 px** de haut ; à 390 px, de
**457 à 405 px**. À 1440/1180 px, sa hauteur reste pilotée par le titre/la pancarte,
qui ne sont pas modifiés. Ces mesures isolées ne représentent pas une capture de
la page connectée avec sa barre latérale.

Validation : **28 tests ciblés verts**, build Vite/PWA réussi. L’audit strict
reste NON CONFORME sur les écarts historiques du dépôt ; aucune couleur, ombre
floue ou valeur de rayon ajoutée par ce changement.
