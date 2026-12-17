# Fiche de page — Planning

> Fiche de travail rédigée à la demande du fondateur pour raccorder le voyant
> aux notifications de la cloche. Les faits ci-dessous décrivent le code existant ;
> ils ne prétendent ni valider une nouvelle maquette ni établir sa conformité.

## 1. Identité et références

- Route administrateur : `/planning` ; thèmes clair et sombre.
- Motif de la carte culturelle : kuba.
- Cible de l’en-tête : `.sk-plan-encadrement` dans `src/pages/Planning.jsx` et `src/pages/PlanningPostIt.css`.
- Sources : `src/pages/Planning.jsx`, `src/pages/PlanningPostIt.css`, `src/hooks/useNotifications.js`.
- Références communes : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`,
  `identite/DECISIONS-ENTERINEES.md`, `src/styles/tokens.css`, planche du kit
  `docs/planches/planche-24.png` et composants existants de la page.
- Les captures de cette page en clair et sombre n’ont pas été réalisées pour
  cette fiche ; une revue visuelle ne peut pas être déclarée réussie.

## 2. Structure à préserver

1. La coque et la sidebar existantes, leurs droits et leur contexte entreprise.
2. La toile entoure le bandeau de commande et reste distincte de la feuille. Le cadre est collant ; ne pas casser sa superposition, ses menus, ni ajouter de texte sur le tissu.
3. Conserver les vues semaine, mois, jour et demandes, les filtres, la grille, la sélection d’entreprise, le tiroir et les commandes existantes.
4. La cloche du Dashboard reste l’endroit de consultation et de lecture : le
   voyant n’est pas une deuxième liste de notifications sur cette page.

## 3. Voyant demandé — contrat fonctionnel

- Périmètre : Les demandes de modification d’horaires en attente présentes dans la cloche, catégorie `planning` et chemin `/planning`. Les autres notifications ne doivent pas allumer ce cadre.
- Rouge pour au moins une notification pertinente **non lue** ; vert sans texte
  visible lorsque la lecture fiable confirme qu’elles sont toutes lues ou
  absentes ; neutre si le périmètre, les droits ou la lecture sont indéterminés.
  Le nombre d’actions non résolues de la cloche n’est pas le nombre de non-lues.
- Le voyant informe seulement ; il ne marque aucune notification lue et ne
  fabrique pas d’alerte. Conserver une annonce textuelle pour lecteur d’écran.
- Clignotement sur le contour du cadre, en clair et sombre, sans modifier les
  traits décoratifs sous un titre. Le réglage personnel prévu dans Mon entreprise
  désactive le mouvement, pas l’état ni ses couleurs. Respecter aussi
  `prefers-reduced-motion: reduce`.
- Un résultat ancien, une panne ou une réponse hors entreprise ne prouve pas
  qu’il n’y a aucune notification. Après changement d’entreprise ou d’utilisateur,
  ne jamais réutiliser l’état précédent comme état confirmé.

## 4. Formes, mesures et interdits

Cadre actuel : lisière 26 px, position collante `top: 8px`, marge 8 px 14 px 0, bordure `var(--charte-trait)`, rayon 0 et double ombre dure. Conserver les adaptations mobiles existantes.

- Conserver les formes et les commandes de l’écran actuel ; les futures
  modifications se limitent au voyant et à son annonce accessible. Utiliser les
  jetons de la charte, sans couleur écrite en dur ni nouvel effet flou.
- Ne pas déplacer le motif, refaire le bandeau, ajouter un défilement, toucher
  aux calculs, inventer de données ni ouvrir les notifications dans la page.
- Le vert sans texte visible déroge à la règle de statut non exprimé par la seule
  couleur ; le fondateur a validé ce comportement pour ces voyants. Documenter
  explicitement l’extension dans `identite/DEROGATIONS.md` lors de l’implémentation,
  en conservant l’annonce accessible. Aucune conformité globale n’est présumée.

## 5. États et recette avant livraison

1. Au chargement ou sans entreprise vérifiable : neutre ; pas de faux vert.
2. Sources pertinentes disponibles et aucune non-lue : vert sans texte visible.
3. Notification pertinente non lue : rouge ; une notification d’un autre domaine
   ne modifie pas le voyant.
4. Après lecture dans la cloche, retour à l’état approprié ; vérifier les limites
   existantes du stockage des lectures et les mises à jour inter-onglets.
5. Erreur, absence de droits, requête bloquée et changement de périmètre : neutre
   tant qu’un résultat fiable n’est pas confirmé.
6. Toggle personnel désactivé ou mouvement réduit : couleurs fixes ; toggle
   activé : clignotement, dans les deux thèmes.
7. Vérifier la navigation, les données métier, les permissions, l’accessibilité
   clavier/lecteur d’écran et l’absence de débordement mobile.

## 6. Captures, portes et résultat

- Captures clair et sombre à 1 440 px : **à réaliser** après implémentation ;
  vérifier aussi un écran mobile et le mouvement réduit.
- `npm run charte -- --strict` : **non exécuté pour cette fiche** ; les écarts
  existants ne valent pas validation de la page.
- Tests fonctionnels et build pour le futur raccordement : **à réaliser**.
- Notation automatique et visuelle : **non mesurée** ; aucune fusion déduite
  de cette fiche seule. Les plans et documents existants ne remplacent pas une
  vérification visuelle de l’écran réel.

## 7. Déclaration

Fiche préparatoire fondée sur le code et les propositions acceptées ; elle ne
certifie pas un rendu ni une nouvelle décision juridique. Aucun comportement de
cette page n’a été modifié pour la rédaction de cette fiche.

## 8. Toggles de visibilité — demande du 15 octobre 2026

### Contrat validé dans la conversation

Le fondateur demande deux petits toggles pour masquer **entièrement** et
indépendamment les panneaux « Modèles à glisser-déposer » et « Filtres, équipes
et légende ». Il valide leur maintien hors des panneaux pour les réafficher,
puis autorise le code. Cette demande étend le périmètre de la présente fiche
au-delà du voyant ; elle ne refait ni le bandeau ni la grille.

- Commandes compactes regroupées juste avant les panneaux : « Masquer les
  modèles » et « Masquer les filtres ». Toggle activé = panneau masqué.
- Les panneaux sont visibles par défaut. Le choix de masquage reste local à
  la page montée, sans nouvelle écriture en base ni dans le stockage navigateur.
- L'attribut `hidden` retire tout le panneau du rendu et de la navigation au
  clavier ; une règle ciblée garantit `display: none` malgré la peau existante.
- Les panneaux restent montés : le repli interne et les filtres sélectionnés
  sont conservés. **Masquer les filtres ne désactive pas le filtre appliqué.**
- Les deux commandes restent visibles, utilisables avec Tab/Espace, nommées et
  liées aux panneaux par `aria-controls`. Position du curseur et mots
  « Activé » / « Désactivé » : l'état ne dépend pas de la couleur.
- Couleurs et rayons issus exclusivement des jetons existants ; pas d'animation,
  pas de nouvelle action principale ni de changement du drag & drop.

### Résultat et limites

- 60 tests passent : 4 nouveaux tests de visibilité et 56 tests de câblage
  Planning existants (`planningVisibility.test.jsx`, `cablagePlanningEnCheck.test.js`).
- Build Vite/PWA réussi ; `git diff --check` réussi.
- ESLint : aucun diagnostic dans le nouveau composant et ses tests ; Planning
  garde exactement ses 7 diagnostics antérieurs (1 erreur, 6 avertissements).
- Audit global `npm run charte -- --strict` : **NON CONFORME**, 2 conformes,
  3 écarts, 7 contrôles à l'œil et 3 non applicables. Aucune conformité globale
  revendiquée ; les écarts hérités ne sont pas corrigés par ce chantier.
- Captures dans `docs/captures/planning-visibilite/` : clair/sombre 1440 px,
  clair 390 px et sombre 320 px, panneaux visibles puis masqués.
- Recette Chromium **isolée** des vrais panneaux extraits de `Planning.jsx`
  et du composant de commandes, avec CSS réel ; états internes initialement
  repliés et données simulées. Navigation Tab/Espace, masquage indépendant,
  masquage simultané, réaffichage et retour à la position initiale validés.
  Aucun débordement horizontal ni erreur JavaScript dans ce périmètre.
- Espace récupéré dans cette recette : 205 px à 1440 px, 327 px à 390 px,
  352 px à 320 px. Détails dans `recette.json`. Ces mesures ne sont pas celles
  d'une session utilisateur authentifiée ni d'un planning chargé en production.
- Limites : pas de recette complète authentifiée/RLS ni de glisser-déposer
  métier dans cette recette ; pas de score visuel global attribué.
- Implémentation locale terminée, **non déployée**.

## 9. Cohérence des grilles — raccordement fiche employé

Demande acceptée : la grille et les calculs doivent interpréter la validité des
modèles de manière cohérente avant toute nouvelle affectation depuis la fiche.
Conserver les absences, jours fériés, teintes et dérogations locales existants ;
ce raccordement ne rend pas ces dernières persistantes ni limitées à une date.
Ne pas confondre les dates du modèle avec l'historique de l'affectation d'une
personne. Celui-ci doit être traité séparément et ne peut pas être inventé.
La recette requiert les tests de Planning et de calcul, puis les captures clair
et sombre ; cette extension documentaire ne certifie aucun résultat visuel.

### État de la préparation locale

- L'horaire de base de la grille réemploie désormais le résolveur journalier du
  calcul pour la validité des modèles, leurs jours et les heures personnalisées.
  Le planning ne choisit pas un modèle non déclaré général en l'absence de
  général, et ne complète plus une affectation personnelle incomplète par des
  horaires inventés. Une affectation vers un modèle introuvable ou étranger ne
  produit pas de case d'horaire de base. Absences, jours fériés et surcharges
  restent traités par les chemins antérieurs, dont certains sont locaux.
- Cette convergence est volontairement **partielle** : le calcul possède encore
  un repli vers une grille non générale, des lecteurs et fonctions SQL utilisent
  d'autres règles, les erreurs de chargement ne sont pas toutes différenciées de
  l'absence et aucun lecteur ne consomme un historique d'effet métier. Des
  modèles attribués restent modifiables et la ligne actuelle n'a pas d'historique
  daté. Les cas inconnus et la protection des anciennes écritures restent à
  concevoir avant toute nouvelle affectation.
- 115 tests ciblés (Planning, calcul et résolveur) et lint ciblé réussis ; pas de
  recette visuelle ni de session authentifiée. Les changements restent locaux,
  non déployés et ne permettent pas de qualifier le parcours complet.
- Contrôle complémentaire : 154 tests ciblés réunissant fiche, équipes, journal
  SQL simulé, Planning et calcul réussis ; build Vite/PWA réussi avec
  avertissement sur la taille des bundles. La suite complète n'a pas été
  relancée après ces derniers changements.

- Préparation supplémentaire : les versions d'affectation distinguent maintenant
  portée habituelle et exception d'une seule journée. La garde globale des
  anciens écrivains est testée localement mais reste désactivée, et les lecteurs
  Planning/Pointages n'utilisent pas encore les versions : aucune bascule n'est
  autorisée sur cette seule base.

## 10. Lisibilité sombre et bouton de suppression — 15 octobre 2026

### Contrat validé

Le fondateur signale le badge « Aujourd’hui », les sous-totaux et une bande
peu discernable (captures image-114 / image-115), valide l'examen des autres
zones sombres puis autorise le code. Il ajoute le bouton « Supprimer la demande »
voisin de « Remettre en attente ». Périmètre : présentation, pas de modification
des demandes, droits, filtres, calculs ni écritures Supabase.

### Corrections

- Correctifs CSS limités à `.sk-plan-page--postit[data-theme='dark']` : fonds et
  textes hérités `--sk-*` raccordés aux jetons de la page ; séparateurs plus
  contrastés, poignée de défilement visible et rubans décoratifs assourdis.
- Badge Aujourd’hui semaine/mois, jours sélectionnés et choix de disponibilité :
  texte papier sombre sur aplat d'encre claire. Le choix neutre fixe explicitement
  son fond pour ne pas hériter de la règle plus spécifique de l'ancienne feuille.
- Sous-totaux du jour à l'encre pleine ; petits compteurs d'équipes, commandes,
  disponibilité neutre, cellules vides, zéros de récapitulatif et casiers « Libre »
  à l'encre douce, sans opacité héritée sur les zéros. Jour indisponible éclairci
  en conservant son signal ; ancien dégradé du bouton principal supprimé en sombre.
- Le bouton de suppression avait `is-dossier`, sans règle CSS associée.
  Raccordement à `is-suppression`, qui existe déjà, avec focus clavier explicite
  dans les deux thèmes. Libellé, icône, confirmation et gestionnaire conservés.
- Les mots des sept casiers peuvent se couper dans leur propre colonne sur petit
  écran plutôt que se superposer ; adaptation commune aux deux thèmes.
- La bande étroite de la seconde capture ne permet pas de certifier son composant
  exact. Le traitement couvre rubans décoratifs, séparateurs et rail de grille ;
  aucune fonctionnalité supposée manquante n'est inventée.

### Résultat et limites

- **85 tests ciblés / 5 fichiers verts** : 7 nouveaux tests AST/contraste,
  56 de câblage Planning, 4 de visibilité, 14 de placement de l'assistant,
  4 de défilement des fenêtres.
- Tests de la classe réellement raccordée, absence de suppression directe au
  clic, conservation de la confirmation, inversion des couleurs, sous-totaux,
  contraste des séparateurs ≥3:1 et texte ≥4,5:1 sur paires calculées des jetons.
- Build Vite/PWA réussi ; `git diff --check` réussi. Nouveau test ESLint propre ;
  Planning conserve ses 7 diagnostics hérités (1 erreur, 6 avertissements).
- Audit charte global strict **NON CONFORME** : 2 conformes, 3 écarts,
  7 contrôles à l'œil, 3 non applicables. Pas de conformité globale revendiquée.
- Captures dans `docs/captures/planning-contrastes/` : clair/sombre 1440 px,
  sombre 390 et 320 px, détail Demande au focus dans les deux thèmes.
- Recette Chromium **isolée** : vrais `thead` et cartes Demandes extraits de
  `Planning.jsx`, CSS de production, états de saisie représentatifs et données
  simulées. Ce n'est pas une session authentifiée ni une recette complète de
  toutes les vues/modales du Planning.
- Sur les textes actifs de ce montage sombre : contraste minimal **5,08:1** au
  repos, aucun texte sous 4,5:1 au repos et sur les huit états de survol contrôlés
  (jours/choix sélectionnés, équipe, ajout, suppression et approbation).
  Mesures couleurs CSS compositées et opacités prises en compte ; gradients
  décoratifs hors calcul. Contrôles désactivés exclus du seuil des textes actifs.
- Aucun débordement horizontal de page ni erreur JavaScript dans ces quatre
  configurations. La grille conserve son défilement interne existant.
- Activation clavier du bouton : appelle la **demande de confirmation** avec la
  bonne demande dans le montage ; le bouton voisin appelle bien le retour au
  statut `pending`. Les tests AST couvrent le raccordement de la vraie confirmation.
  Aucune suppression réelle ni test de droits/RLS exécutés.
- Les couleurs mesurées en clair sont identiques à celles du CSS de base, hors
  raccordement du bouton et focus. La recette relève des contrastes clairs
  préexistants insuffisants (certains zéros, Libre, sous-total courant, statut en
  attente) : ils ne sont pas corrigés silencieusement dans ce chantier sombre.
- Détails des mesures, états et limites dans `recette.json`. Aucun score visuel
  global attribué. Implémentation locale terminée, **non déployée**.

### Vérification de livraison

Le premier passage CI de la PR 668 a révélé une assertion de non-modification
des couleurs dans `planningModalesDefilables.test.js` qui englobait toute la fin
de la feuille, donc aussi la nouvelle section indépendante de contrastes. La
lecture du test est maintenant bornée à la section de défilement ; ses quatre
assertions de structure, hauteur, flex et absence de couleurs restent inchangées.
Les 85 tests ciblés passent après ce correctif. Déploiement demandé explicitement
par le fondateur ; le statut PR/Vercel fait foi pour la publication.


## Extension validée — personnage messager, cadres intangibles

- Le fondateur valide le personnage semi-réaliste noir à coupe afro et t-shirt
  En-Check, puis son essai articulé. Il impose : aucune modification des tailles
  de cadres, des espacements, des titres, des commandes, du contenu, des motifs
  ou du double feutre. Le personnage s'adapte, jamais le cadre.
- Préférence personnelle dans Mon entreprise : Cadre clignotant / Personnage
  messager / Sans animation. Choix exclusif. Conservation des anciens choix,
  stockage atomique par compte et navigateur, synchronisation entre onglets.
- En mode personnage, le cadre retrouve son habillage d'origine, sans voyant
  coloré clignotant. Le messager est limité aux notifications pertinentes non
  lues déjà confirmées par la cloche ; ni nouveau compteur métier, ni lecture
  automatique, ni faux signal vert en cas d'erreur.
- Insertion absolue sur une surface déjà positionnée. Mesure en lecture seule
  des textes, commandes, illustrations, motifs, plis, viewport et ancêtres
  rognants. Aucun style ajouté au cadre ; si aucun emplacement sûr n'existe,
  aucun personnage. Le plus petit emplacement autorisé fait 64 × 44 px ; le
  texte n'apparaît que si un emplacement de 220 × 80 px est disponible.
- L'habillage et le contenu ne reçoivent ni padding ni espace réservé. Le
  calque est non interactif et n'intercepte aucun clic. La cloche et son
  fonctionnement restent inchangés. L'annonce accessible existante reste active.
- Animation courte, une seule fois par signal non lu et périmètre dans l'onglet
  (mémoire bornée), puis pose fixe. Réduction des animations : pose fixe.
  Compte/entreprise changés : aucun ancien état confirmé réutilisé.
- Résultat et mesures de recette : voir
  `docs/captures/messager-cadres/recette.json` après vérification. Aucun
  déploiement n'avait été effectué lors de la recette locale. Le fondateur
  valide ensuite l'intégration et autorise sa publication le 15/10/2026.

## Préparation de la semaine personnalisable

La maquette choisie prévoit des jours indépendants, la copie sélective, une
échéance et l'information explicite sur les dates passées. L'éditeur et ses
contrôles sont préparés dans `src/components/planning/preparation/` : ils ne
sont branchés à aucune fenêtre de production. Un montage de recette interne
non activé relie Planning à l'éditeur versionné et refuse les lectures
incomplètes ; il inclut une édition d'exception future et la fiche d'une
personne existante et un brouillon pour une nouvelle personne. La création et
son horaire ne sont pas atomiques et un échec partiel doit être repris ; Pointage
n'est pas raccordé. En particulier le message de protection du passé ne doit
pas être présenté sur une ancienne écriture qui ne la garantit pas.

Des prototypes isolés sous `supabase/preparations/horaires/` préparent les
semaines générales et personnelles, les modèles versionnés, les exceptions
corrigibles ou annulables, le verrouillage optimiste et des lectures bornées.
Un pont de calcul expérimental refuse les périodes dont une journée est
inconnue. Aucune migration n'a été appliquée et aucun appel client n'est
accordé. La dernière semaine ou le dernier modèle futur peut être corrigé par
ajout de version ; les annulations et corrections plus anciennes restent à
concevoir. Il reste aussi les transferts d'entreprise et la migration des données, à brancher
tous les lecteurs et écrivains (Planning, fiche, calculs, salarié et borne),
et à valider les droits en session réelle. Les anciens parcours et le moteur
actuel ne garantissent pas encore la protection du passé de bout en bout.


### Correction du messager — textes précis et salut (15/10/2026)

- Le fondateur rappelle que le texte doit décrire la notification réelle :
  absence en attente de réponse, modification de planning, retard signalé,
  heures supplémentaires à vérifier ou anomalie de pointage à consulter.
  Aucun texte générique de remplacement. Le type est vérifié parmi les lignes
  non lues de la cloche ; une anomalie seule ne devient pas une alerte d'heures
  supplémentaires. La disponibilité des sources reste nécessaire.
- Remplace le seuil de texte 220 × 80 px : format horizontal 252 × 64 px ou
  232 × 44 px. Dans Retards, priorité au format compact 232 × 44 px. Cadres,
  marges, motifs, double feutre et commandes inchangés ; masquage conservé
  si la place manque, sans débordement ni chevauchement.
- Remplace le caractère entièrement non interactif : seul le personnage
  devient un bouton natif « Saluer le messager », activable au clic, Entrée
  et Espace. La zone du texte n'intercepte pas les clics.
- À l'activation, disparition de l'enveloppe et de la lettre, salut du bras
  pendant 1,8 s puis repos sans lettre. Le texte reste présent. Aucun panneau
  de cloche ouvert, aucune lecture de notification enregistrée. Un nouveau
  signal remonte le personnage dans son état initial avec lettre.
- Mouvement réduit ou onglet caché : état final fixe, lettre retirée après
  activation, sans animation. L'illustration reste le rig raster/SVG approuvé ;
  aucune nouvelle pose générée et aucune modification du visage.
- Recette Retards sur vrais composants/CSS à cinq largeurs, clair/sombre,
  données fictives : `docs/captures/messager-salut/recette.json`. Pas de
  recette authentifiée ni de déploiement pour cette correction locale.


### Présentation choisie — mini-fiche courrier A (15/10/2026)

Après rejet du texte brut, deux maquettes sont montrées dans le cadre Retards
existant ; le fondateur choisit explicitement A. La mini-fiche utilise un papier
ivoire, une enveloppe décorative, « À consulter », le message précis et un double
feutre terre discret. Même papier lisible en clair et sombre. Composant partagé
par les cinq pages, aucun changement aux cadres.

La fiche et ses ombres dures restent dans l'emplacement mesuré : 4 px réservés
à droite et en bas, sans rognage ni place ajoutée au cadre. Retards garde le
format compact. Le salut au clic reste inchangé, sans marquer de notification
comme lue. Résultat : `docs/captures/messager-courrier/` (captures clair/sombre,
mesures navigateur). 58 tests ciblés et build réussis ; contrôle charte global
C1/C9/C10 toujours non conforme avec compteurs inchangés. Correction locale,
non déployée.

Validation de livraison : le fondateur valide la mini-fiche A intégrée et
autorise explicitement son déploiement le 15/10/2026. Le statut PR/Vercel fait
foi pour la publication effective.


### Masquer la mini-fiche au clic — 15/10/2026

À la demande du fondateur, cliquer la mini-fiche la masque immédiatement,
sans retirer le personnage ni déclencher son salut. Bouton natif également
activable par Entrée/Espace, focus rendu au personnage. Le masquage reste
local à cette apparition (pas de stockage ni marquage lu) et résiste aux
remesures ; une nouvelle clé de notification réaffiche la fiche. Le salut
au clic sur le personnage est conservé. Style A, cadres et commandes
inchangés. Test DOM de disparition, focus, absence d'écriture et nouveau
signal réussi. Correction locale, non déployée.


### Précision du fondateur — consulter puis masquer (15/10/2026)

Remplace le simple masquage demandé juste avant : le clic sur la mini-fiche
ouvre la destination concernée puis masque la fiche. Le clic sur le personnage
reste uniquement le salut. Absences ouvre « Demandes employés », en attente ;
Planning ouvre « Demandes », en attente. Retards rejoint sa liste, efface la
recherche et applique la date du résumé de retard quand elle est fournie.
Pointages ouvre les alertes/la liste et retire les filtres masquants ; les
destinations vers une autre page suivent le chemin réel de la notification.
Heures supplémentaires rejoint la liste des heures ou Pointages selon la
notification source. Le périmètre entreprise est conservé vers Pointages.

La cible vient d'une vraie notification non lue qui justifie le texte affiché.
Une notification agrégée ouvre une liste, jamais une fiche individuelle inventée.
Pas de date déduite de l'horodatage d'envoi : seulement une date explicitement
fournie ou celle de la clé du résumé journalier. Sans date, la période
courante reste celle affichée. Les onglets internes sont ouverts dans la page
existante ; aucune seconde route de traitement métier n'est créée.

Le masquage d'interface est conservé en mémoire bornée dans cet onglet du
navigateur, par compte/entreprise/clé réelle de notification, y compris après
changement de page. Aucun stockage persistant, aucun marquage lu, aucune
suppression de notification. Une nouvelle clé permet une nouvelle fiche.
La destination reçoit le focus et défile à l'écran pour les raccourcis internes.
Le style A et les cadres sont inchangés. Correction locale, non déployée ;
tests du composant, des vraies callbacks de pages et de la sélection de cible
ajoutés. Pas de recette authentifiée ni de nouvelle recette visuelle complète.

Livraison : déploiement explicitement demandé par le fondateur le 15/10/2026.
66 tests ciblés et build réussis ; porte ESLint sans erreur. Le statut de la
PR et du déploiement fait foi pour la publication effective.

Recette de publication : la première CI de la PR 680 a signalé deux assertions
textuelles anciennes. Le sixième changement de vue est le nouveau raccourci
vers les demandes ; le motif est toujours avant la feuille mais dépasse le
budget arbitraire de 220 caractères. Les tests vérifient désormais ce sixième
voyage et bornent la recherche du motif à la vraie ouverture de la feuille,
sans supprimer les contrôles de présence du motif ni du sélecteur unique.
Les 61 tests de câblage/raccourcis concernés passent après correction.
