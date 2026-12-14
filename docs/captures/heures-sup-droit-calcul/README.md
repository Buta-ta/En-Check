# Recette visuelle — droit et calcul d’une journée

Rendus Chromium de `OvertimeDashboard` et des véritables modales, dans un
montage isolé avec deux salariés **fictifs** et des données de démonstration.
Il ne s’agit ni d’une session authentifiée ni d’une vérification des accès à la
base ou de la paie réelle. Le montage temporaire a été retiré après la recette.

- `clair-*` et `sombre-*` : largeur 1440 px ; `mobile-*` : largeur 390 px.
- `ligne` : détail de la première personne et semaine partielle ;
  `calcul` : horloge ; `droit` : balance.
- Résultats : les deux signes s’affichent, le cumul individuel conserve les
  secondes, les tranches sont additionnées, aucun nom de champ interne dans
  la modale de calcul. La balance nomme l’article et la source ; fermeture et
  retour du focus sur le déclencheur contrôlés. Aucun débordement horizontal
  du document et aucune erreur JavaScript dans ces trois rendus isolés.
- Limite relevée dans les journaux du serveur Vite : son analyse des
  dépendances signale un import préexistant sans export correspondant entre
  `payrollService.js` et `tauxHeuresComplementairesService.js`. Le montage
  isolé ne charge pas la paie et ne permet pas de mesurer l’effet de ce défaut
  sur une session réelle.
