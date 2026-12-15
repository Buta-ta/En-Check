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
- **Référence actuelle : maquette 2 « inspiration Skello »**, choisie puis
  explicitement demandée à l'identique par l'utilisateur. La maquette de barre
  précédente est rejetée. Référence archivée :
  `docs/captures/assistant-maquette-2/reference-validee.png`.
- Ouverture par logo : deux suggestions en capsules au-dessus d'un champ ivoire,
  étincelle à gauche, flèche simple à droite, minus discret en haut à droite.
  Fond cuivré translucide, sans contour espresso ni ombre floue. Aucun grand
  titre, badge entreprise ou accordéon à l'ouverture. Capsules : préparation
  seulement, aucun envoi implicite ni activation IA.
- **Largeur plafonnée à 560 px**, alignée à gauche dans le slot existant ;
  même largeur après envoi. Adaptation à 100 % de l'espace disponible sur mobile.
- **Plus de colonne latérale**, même sur grand écran : l'échange reste au même
  point d'insertion, dans le flux, sans modifier la grille Planning. Contenu
  développé défilable limité à min(260 px, 32dvh). Les commandes métier restent
  interactives, sans recouvrement.
- Au premier envoi seulement : échange et commandes secondaires discrètes.
  Exemples, accès métier, scanner et confidentialité regroupés dans une aide
  repliée. Réduire conserve l'échange, « Reprendre l'échange » le réaffiche.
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
7. Étincelle interne : remet le focus dans la saisie sans effacer.
8. Téléphone : échange dans le flux, repliable ; champ amené dans la vue, au-dessus
   de la navigation basse. Clavier physique/virtuel réel à recetter sur appareil.

## Limite fonctionnelle volontaire

Aucune action de création/modification de données ajoutée. L'étape future devra
comprendre le contexte, demander les précisions, montrer un aperçu dans la page
et demander « Appliquer ce planning » avant toute écriture, avec les mêmes droits
et contrôles que les formulaires existants.

## Résultat antérieur — intégration non bloquante (avant maquette 2)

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

## Résultat actuel — maquette 2

La nouvelle peau concerne uniquement l'assistant, pas la navigation ni le
registre métier que l'image générée illustre autour. Silhouette, teinte,
capsules, composition du champ et commandes reprises de l'image choisie.
Les couleurs proviennent exclusivement des jetons clair/sombre existants,
avec mélanges transparents. Exception visuelle explicitée dans DÉR-11.

Recette Chromium avec les vrais composants de la coque et de Jours fériés,
données simulées : clair/sombre 1440, clair 1920 et 390, sombre 320.
Largeur mesurée 560 px sur desktop, 350 px à 390 et 280 px à 320.
Hauteur initiale environ 202 px sur desktop. L'échange reste dans le même slot,
y compris à 1920 px. Les changements d'année restent utilisables ; sélection
d'une suggestion sans envoi, réduction/reprise, fermeture par Échap,
réouverture Ctrl K et conservation du brouillon vérifiées. Aucun débordement
horizontal ni erreur JS. Captures compactes, développées et détail de barre :
`docs/captures/assistant-maquette-2/`, mesures `recette.json`.

Pas d'écriture de données, pas de changement du moteur de recherche ni de ses
protections compte/entreprise/route/TTL/annulation/consentement externe. Pas de
validation auth/RLS en production ni de clavier mobile physique.

Vérifications finales : **309 tests / 13 fichiers verts** sur le périmètre
assistant et pages impactées. Complément : **78 tests / 8 fichiers assistant
verts** (périmètres partiellement communs, ne pas additionner les comptes).
Build Vite/PWA réussi, avertissement de taille de chunks. ESLint des deux
composants JS modifiés et de leurs deux fichiers de tests : aucun diagnostic.
Porte lint `eslint.gate.config.js` globale : 0 erreur, 8 avertissements hérités.
Diff check réussi. Audit charte strict global toujours NON CONFORME :
2 conformes / 3 écarts / 7 à l'œil / 3 non applicables ; l'exception visuelle de
cette barre ne vaut pas régularisation de la charte globale.

État lors de la recette : changements locaux, non déployés.
Mise en production ensuite demandée explicitement par l’utilisateur ;
le statut effectif est à vérifier dans la PR et le déploiement Vercel associés.
