# Messager — textes précis et salut au clic

Correction locale demandée après le déploiement de la PR 678. Non déployée.

## Comportement

Les lignes non lues de la cloche existante déterminent le texte :

| Domaine | Texte si la notification correspondante existe |
| --- | --- |
| Absences | Une demande d’absence attend votre réponse. |
| Planning | Une demande de modification est à consulter. |
| Retards | Un nouveau retard a été signalé. |
| Heures supplémentaires | Des heures supplémentaires sont à vérifier. |
| Pointages | Une anomalie de pointage est à consulter. |

Aucun remplacement générique. Les compteurs historiques Pointages/Heures
couvrent des faits communs : une anomalie seule n'autorise pas le texte sur les
heures supplémentaires ; sur Pointages, des heures seules sont nommées comme
des heures, pas comme une anomalie. Aucun changement de compteur métier ni de
requête. Les sources doivent être disponibles.

Le texte peut désormais tenir dans un en-tête bas : 252 × 64 ou 232 × 44 px,
avec priorité au format 232 × 44 dans Retards. La mesure reste en lecture seule.
Aucune feuille CSS des cadres existants n'a changé. Motifs, double feutre,
dimensions, titres et commandes restent inchangés.

Le personnage seul devient un bouton « Saluer le messager ». Au clic, Entrée
ou Espace : enveloppe et lettre retirées, salut de 1,8 s, puis bras au repos sans
lettre. Le texte de notification demeure. Aucune ouverture de cloche, aucune
écriture de lecture. Pas de nouvelle pose générée ; même rig raster/SVG.
Mouvement réduit ou onglet masqué : état final fixe. Une nouvelle clé de signal
réinitialise le personnage. Le texte n'est pas une zone cliquable.

## Vérifications

- 58 tests ciblés réussis sur huit fichiers : classification des messages,
  intégration du hook, géométrie, animation finie, clic sans écriture de lecture,
  états rouge/vert/neutre et préférence exclusive.
- Build de production réussi ; avertissement existant de taille des chunks.
- ESLint propre sur les composants/utilitaires concernés ; porte d'exécution
  globale : aucune erreur, neuf avertissements de directives préexistantes.
- Charte stricte globale non conforme mais compteurs identiques à HEAD :
  C1 = 3897 couleurs en dur, C9 = 105 ombres floues, C10 = 314 rayons hors liste.

## Recette navigateur et limites

Chromium réel, composants Retards et CSS de production, données fictives :
**pas une session authentifiée ni une recette complète des cinq pages**.

Dix configurations : clair/sombre × 1440, 1100, 768, 390 et 320 px.
Rectangles avant/après identiques pour les cadres, titres et commandes ; aucun
chevauchement détecté. Texte présent à 1440, 1100 et 768 ; à 390 le dessin seul
est conservé, à 320 il est masqué faute d'espace sûr. Ces résultats ne
promettent pas la présence sur tous les contenus et toutes les largeurs.

Clic : disparition de la lettre observée, bras en mouvement puis arrêt,
activation clavier Entrée et Espace, changement en mouvement réduit pendant le
salut, aucune fenêtre ni écriture localStorage, aucune erreur JavaScript.
Mesures : `recette.json`. Captures clair/sombre et capture du salut ci-contre.
