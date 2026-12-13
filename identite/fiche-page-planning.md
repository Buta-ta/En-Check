# Fiche Planning — complément limité au défilement des formulaires

## Demande et périmètre

Route `/planning`. Rendre défilables « Nouveau modèle En-Check » et « Ajuster le
planning du collaborateur » sur les petits écrans, **y compris les ordinateurs
à faible hauteur disponible**. Aucune refonte ni modification des formulaires.
Les variantes Modifier le modèle / Attribuer un planning partagent ces fenêtres.

## Interdits pour cette intervention

Ne changer ni texte, champ, ordre, validation, horaire, pause, couleur, gestion
des données, ni action. Ne pas étendre le correctif aux autres modales.
Conserver la peau existante et ses éléments décoratifs ; seuls la limite de
hauteur et le comportement de défilement sont corrigés.

## Recette

- Tous les champs et boutons sont joignables sur écran bas et téléphone.
- Le corps défile, sans écraser les champs ; titre et pied restent accessibles.
- Sur très faible hauteur (≤360 px), toute la fenêtre peut défiler.
- Pas de débordement horizontal ajouté.
- Sur grand écran, aucun défilement si le contenu tient naturellement.

## Résultat — 15/10/2026

Classe dédiée sur les deux fenêtres seulement. Repli dans le calcul de hauteur :
`--plq-decalage` n'était pas hérité depuis le bandeau, ce qui invalidait le max-height.
Défilement vertical du corps et non-compression de ses enfants ; défilement de la
boîte entière sous 360 px de hauteur. Le JSX est strictement inchangé hors ajout
de ces deux classes (comparaison automatisée avec le commit de base).

Captures et mesures : `docs/captures/planning-modales-scroll/` : sept dimensions,
deux formulaires, captures clair/sombre 1440 px. Données fictives, vrai JSX et CSS,
pas une session authentifiée. 60 tests ciblés verts, build réussi. Audit charte
strict global NON CONFORME sur la dette existante ; pas de conformité globale annoncée.
