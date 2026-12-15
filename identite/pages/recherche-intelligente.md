# Recherche intelligente — accès par la marque, assistant intégré

## Décisions validées

L'utilisateur remplace la barre permanente par les logos de navigation En-Check
cliquables. Aucun nouveau bouton dans les rangées métier. Les logos décoratifs,
chargements, documents, exports et écrans publics restent inertes.

La demande suivante remplace le dialogue modal par une saisie compacte sous
l'en-tête : aucun flou, voile, focus captif ni fermeture au clic extérieur.
L'utilisateur peut continuer à travailler dans la page pendant l'échange.

## Structure et références

- Géométrie de marque inchangée : D-025, `EnCheckBrandMark`,
  `docs/captures/logo/choix-2-tablette-support.png`.
- Navigation, titres, pancartes et actions métier conservés. Aucun dock permanent,
  aucun espace réservé au repos, aucun bandeau ajouté.
- Premier clic : une ligne de saisie et ses commandes (46 px mesurés), pas de
  grande carte d'accueil. Exemples, accès rapides et confidentialité repliés.
- Échange développé à droite seulement si l'espace de travail mesure au moins
  1600 px. La colonne occupe 360 px réels et ne recouvre pas le contenu ; il reste
  au moins 1224 px au contenu principal avant les marges de sa coque.
- Sinon, échange repliable dans le flux sous l'en-tête. Le seuil porte sur le
  workspace complet et non sur sa colonne rétrécie : pas de bascule en boucle.
- En-têtes partagés et pages Planning, Employés, Paie, Dashboard et Jours fériés :
  point d'insertion explicite. Repli en tête de coque protégée sans slot.
- Bouton de marque transparent, nom accessible et aide au survol/focus.
  Nouveaux styles sans couleur littérale, focus avec les jetons existants.
  Présentation des réponses héritée, sans refonte globale de sa charte.

## Recette

1. Au repos : ni barre basse ni hauteur réservée.
2. Logos de navigation : clic, Entrée ou Espace ouvrent la saisie et la focalisent.
3. Page toujours interactive : pas de `dialog`, backdrop, flou ou `inert`.
   Le panneau n'emprisonne pas Tab ; Échap ne le ferme que depuis son contenu,
   sans intercepter une autre modale.
4. Réduire/fermer conserve brouillon et échange dans le même contexte. Fermeture
   explicite restitue le focus au déclencheur ; Nouvelle discussion efface.
5. Aucun envoi à l'ouverture. Ctrl/Commande K conservé. Une autre modale ouverte
   ne doit pas être recouverte ou perdre son focus.
6. Changement de compte/entreprise, route et expiration : protections existantes
   conservées ; aucune donnée RH dans le stockage persistant. Requêtes annulées
   à la fermeture et au changement de contexte.
7. Logo interne : remet le focus dans la saisie sans effacer.
8. Téléphone : échange dans le flux, repliable ; champ amené dans la vue, au-dessus
   de la navigation basse. Clavier physique/virtuel réel à recetter sur appareil.

## Limite fonctionnelle volontaire

Aucune action de création/modification de données ajoutée. L'étape future devra
comprendre le contexte, demander les précisions, montrer un aperçu dans la page
et demander « Appliquer ce planning » avant toute écriture, avec les mêmes droits
et contrôles que les formulaires existants.

## Résultat — intégration non bloquante

Implémenté dans la coque admin protégée : fournisseur workspace, points
d'insertion, section non modale, extension/réduction, colonne latérale réelle,
focus clavier et sauvegarde en mémoire dans le même contexte. Logos décoratifs
et publics inchangés. Nouvelle discussion et changements de contexte effacent
les états ; fermeture simple les conserve. Aucune modification de base.

- **307 tests réussis / 13 fichiers** : accès logo et raccourcis, interaction
  métier pendant l'ouverture, présentation non modale, passage latéral → inline
  avec brouillon conservé, Planning et en-têtes impactés, moteur de conversation.
- **Build Vite/PWA réussi**, avertissement de taille des chunks hérité.
- **Diff check réussi**. ESLint du cœur assistant et du test d'accès réussi.
  Sur tous les fichiers JS/JSX modifiés : 27 diagnostics, tous présents dans HEAD
  (comparaison règle/message hors numéros de lignes des extraits), aucun ajouté.
- Audit charte global **NON CONFORME** : 2 conformes / 3 écarts / 7 manuels /
  3 non applicables. Ce chantier ne prétend pas régulariser les styles hérités.
- Recette Chromium : clair/sombre 1440 et 1920, clair 390, sombre 320.
  Aucun débordement horizontal ni erreur JS. Ligne compacte 46 px dans les six
  cas ; latéral uniquement sur 1920. Changement d'année de la page pendant
  ouverture, réduction, Échap, réouverture Ctrl K et conservation du brouillon
  vérifiés dans chaque format.
- Captures compactes/développées : `docs/captures/recherche-integree/`.
  Mesures automatisées : `docs/captures/recherche-integree/recette.json`.

Captures réalisées avec les vrais composants et des données simulées, sans
requête RH réelle ni écriture. Pas de validation production, auth/RLS ou clavier
mobile réel. Les captures antérieures de `docs/captures/recherche-logo/`
montrent l'ancien dialogue et ne représentent plus l'interface actuelle.
