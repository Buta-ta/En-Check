# En-tête aligné et contacts non étirés

## Périmètre de la vérification

Captures Chromium du JSX d'en-tête **extrait de `Employes.jsx`**, de la vraie
`PancarteEnseigne` et du vrai `CarteEmploye`, avec leurs feuilles CSS et les imports
de la page. Deux personnes fictives, téléphone/courriel renseignés et contrat
complet/incomplet. Colonne de navigation simulée de 224 px jusqu'à 820 px.
Ce montage n'est **pas** une session authentifiée de production : le contenu de
la navigation, le chargement des données et les droits ne sont pas évalués ici.
Les actions RH restent couvertes par les tests existants, pas par ces captures.

## Assertions navigateur

Largeurs de fenêtre : 1568, 1440, 1180, 1024, 820, 768 et 390 px.
Pour chaque largeur utile supérieure à 480 px : centres verticaux du bloc titre,
de la pancarte et du bloc actions égaux (tolérance 2 px), aucune intersection
horizontale entre les trois zones. À toutes les largeurs : aucun débordement
horizontal de page et direction `row` des contacts. Aucune erreur JavaScript.
Sous 480 px **disponibles**, le titre et la pancarte restent en première ligne ;
les actions passent dessous. Les captures ne prétendent pas tenir tous les
contrôles sur une seule ligne sur téléphone.

`mesures.json` contient les rectangles avant/après réellement lus dans Chromium.
Le CSS avant est celui du commit de base 5f926c5. Les données et imports sont
identiques entre les deux versions.

| Fenêtre | En-tête avant → après | Carte avant → après |
| --- | --- | --- |
| 1440 | 172 → 172 px | 407 → 373 px |
| 1180 | 356 → 188 px | 347 → 279 px |
| 1024 | 348 → 196 px | 347 → 313 px |
| 390 | 405 → 298 px | 336 → 268 px |

Les cartes gardent leur nombre de colonnes existant (notamment quatre dès
1280 px de fenêtre). Dans les colonnes étroites, les contacts peuvent revenir
à la ligne, mais ne s'étirent plus sur toute la largeur de leur conteneur.

## Résultats complémentaires

- 149 tests ciblés verts, quatre fichiers (annuaire/équipes/tâches, en-tête,
  placement du coffre RH, vocabulaire).
- Build Vite/PWA réussi.
- Audit charte strict : **NON CONFORME**, comme la base (dette globale).
- Captures 1440 px clair/sombre ; captures claires des six autres largeurs.
- Aucun changement de backend, permissions, libellés métier ou destinations
  des liens. Double feutre et motifs conservés.
