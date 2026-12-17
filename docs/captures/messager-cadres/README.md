# Recette locale — messager dans les cadres existants

Intégration du personnage validé dans les en-têtes Absences, Heures supplémentaires,
Pointages, Retards et Planning. Aucun déploiement ni changement de données métier.

## Ce qui a été vérifié

- Chromium réel, vrais composants et CSS de l'application, données fictives.
  Pour Planning et Retards, JSX des en-têtes extrait des pages réelles.
  **Ce n'est pas une recette de bout en bout sous session authentifiée.**
- 30 configurations : cinq pages × clair/sombre × largeurs 1440, 390 et 320 px.
- Comparaison des rectangles et métriques de mise en page avant/après activation
  du personnage : cadres, titres, commandes et illustrations existants inchangés.
- Aucun recouvrement des textes ou commandes détecté ; personnage contenu dans
  sa surface. Retrait quand l'état devient lu ou inconnu.
- Préférence exclusive ; fermeture de la modale par Échap et restitution du focus.
- Mouvement réellement observé, arrêt après la séquence de 7,6 s, pas de redémarrage
  pour le même signal, calque sans interception des clics. Aucune écriture de clé
  de lecture de notification pendant cet essai.
- Réduction du mouvement activée pour les 30 configurations géométriques : pose
  fixe. Essai séparé sans réduction du mouvement pour vérifier la séquence.

Résultats détaillés : `recette.json`. Captures clair/sombre à 1440 et 390 px :
`{page}-{clair|sombre}-{largeur}.png`. Le personnage reste volontairement petit :
les cadres ne sont jamais agrandis pour lui. Sur d'autres contenus ou largeurs,
l'absence est le comportement prévu si aucun emplacement sûr n'est trouvé.

## Contrôles techniques

- Build de production réussi (avertissement sur les gros chunks).
- 119 tests de régression ciblés réussis sur 12 fichiers avant ajout des deux
  tests unitaires dédiés à la timeline ; ces derniers sont exécutés séparément.
- ESLint propre sur les composants et utilitaires de cette intégration.
  Les pages complètes conservent deux erreurs préexistantes, vérifiées aussi
  depuis HEAD : `detailEntete` inutilisé dans HeuresSupplementaires et
  `eCorbeille` inutilisé dans Planning, ainsi que leurs avertissements de hooks.
- `npm run charte -- --strict` reste non conforme globalement (C1 couleurs en dur,
  C9 ombres floues, C10 rayons). Cette recette ne constitue pas une validation
  globale de la charte ni une autorisation de fusion.
- Les feuilles CSS des cadres existants n'ont pas été modifiées. Double feutre,
  motifs, dimensions, marges et commandes sont conservés.

## Limites conservées du prototype approuvé

Illustration raster articulée dans un SVG, pas un personnage entièrement
vectoriel. Visage issu d'une seule pose ; logo officiel superposé. Raccords des
membres, appui des pieds et manipulation de l'enveloppe simplifiés. La version
applicative utilise sept WebP locaux (environ 50 Ko) chargés à la demande.
