# Fiche de page — Pointages

> Fiche de travail rédigée à la demande du fondateur pour raccorder le voyant
> aux notifications de la cloche. Les faits ci-dessous décrivent le code existant ;
> ils ne prétendent ni valider une nouvelle maquette ni établir sa conformité.

## 1. Identité et références

- Route administrateur : `/pointages` ; thèmes clair et sombre.
- Motif de la carte culturelle : adinkra.
- Cible de l’en-tête : `PointagesCulturalHero` dans `src/components/PointagesAfroTechSections.jsx` ; `src/pages/PointagesAfroTech.css`.
- Sources : `src/pages/Pointages.jsx`, `src/components/PointagesAfroTechSections.jsx`, `src/pages/PointagesAfroTech.css`, `src/hooks/useNotifications.js`.
- Références communes : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`,
  `identite/DECISIONS-ENTERINEES.md`, `src/styles/tokens.css`, planche du kit
  `docs/planches/planche-24.png` et composants existants de la page.
- Les captures de cette page en clair et sombre n’ont pas été réalisées pour
  cette fiche ; une revue visuelle ne peut pas être déclarée réussie.

## 2. Structure à préserver

1. La coque et la sidebar existantes, leurs droits et leur contexte entreprise.
2. L’en-tête existant `.pointages-cultural-hero` porte une bande culturelle supérieure, la marque, le retour, la navigation, la date, le thème, les alertes et le partage WhatsApp. Sa CSS actuelle comporte une bordure de 1 px, un rayon de 20 px et une ombre floue : ce sont des caractéristiques existantes, pas une approbation de conformité. Il ne possède pas le double feutre de Heures supplémentaires ; définir le support du voyant sans déformer son contenu ni masquer le motif.
3. Conserver les filtres, la période, les indicateurs, le tableau, le témoin du direct, les panneaux de détail et les autorisations de correction.
4. La cloche du Dashboard reste l’endroit de consultation et de lecture : le
   voyant n’est pas une deuxième liste de notifications sur cette page.

## 3. Voyant demandé — contrat fonctionnel

- Périmètre : Les lignes de la cloche classées `pointages` et `assiduite` : anomalies serveur agrégées, signaux d’assiduité, conflits, retards et sorties présumées, pour le même administrateur et le même périmètre. Ne pas compter les congés ou demandes de planning.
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

En-tête actuel : bordure 1 px, rayon 20 px, marge basse 16 px et ombre floue. Ces mesures préexistantes ne constituent pas des valeurs de charte à propager.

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
