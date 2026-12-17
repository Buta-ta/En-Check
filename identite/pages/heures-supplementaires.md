# Fiche de page — Heures supplémentaires (administration)

**Périmètre approuvé par le fondateur : « code maintenant ».**
Fiche préparée à sa demande à partir de l’écran existant, de ses captures et de
ses explications. Elle ne prétend pas être une nouvelle maquette validée.

## 1. Identité et références

- Route : `/heures-supplementaires`. Titre : « Heures supplémentaires ».
- Périmètre : espace administrateur, détail des journées, explications du
  calcul et du droit, et cumul de semaine. La fiche de l’espace employé est
  distincte : `identite/pages/heures-supplementaires-espace-employe.md`.
- Références de travail : captures de la conversation montrant la ligne du
  14/12/2026 et la modale du calcul ; composants existants
  `OvertimeDashboard`, `LigneJourHeuresSup`, `ModaleCalculJour` et
  `PanneauDroit`. Les captures fournies montrent un défaut ; elles ne valident
  pas leur contenu juridique ni les chiffres erronés.
- Références de forme : `identite/CHARTE.md`,
  `identite/DECISIONS-ENTERINEES.md`, `docs/planches/planche-24.png`,
  `docs/captures/heures-sup-modales/boutons.png` et
  `docs/captures/heures-sup-modales/modale-calcul.png`. Ces anciennes captures
  illustrent les formes existantes, non une preuve de justesse des calculs.
- Respecter l’en-tête existant et les choix déjà validés : les bandeaux du
  tiroir de réglages sont en bogolan ; le motif ne s’étire pas et peut se
  répéter. Ne pas modifier le motif de la page ou du tiroir dans ce chantier.
- Clair et sombre ; adaptation mobile ; palette, typographies, espacements et
  rayons des jetons partagés. Formes existantes du kit : boutons pleine et
  contour, champs cadre, messages avec texte, tableau à filets, tuiles
  chiffre + repère et fenêtre modale partagée. Pas de couleur seule pour un
  verdict ; pas de forme ni de couleur inventée.

## 2. Structure à conserver

1. En-tête existant, commandes de période, export et accès aux réglages selon
   les autorisations existantes ; états de chargement, erreur et vide distincts.
2. Résumé et représentation de la période, puis détail par employé.
3. Pour chaque employé : ses journées, regroupées sous la bonne semaine ;
   chaque bande de semaine porte uniquement les données de cet employé et de
   cette semaine. Si la période affichée couvre plusieurs semaines, chacune
   doit être identifiable sans attribuer à toutes la première bande.
4. Chaque journée conserve les chiffres du calcul journalier et deux actions
   distinctes : horloge pour expliquer le calcul, balance pour consulter le
   droit applicable. Un dépassement détecté reste nommé en clair sur la ligne.
5. Conserver la légende voulue par le fondateur, à côté du bouton de réglages :
   « ⚖ droit en vigueur · 🕐 le calcul expliqué ». Réutiliser les mêmes tracés
   que dans les lignes ; pas de nouveau symbole approchant.
6. Le tiroir et ses sauvegardes restent utilisables comme avant : ne pas
   remplacer « Sauvegarder » par « Fermer » ; préserver l’effacement en sortie
   des valeurs refusées sous le plancher légal.

## 3. Contrat métier et juridique

### Calcul journalier — horloge

- Expliquer le temps travaillé, le seuil réellement retenu et son origine, puis
  les tranches réellement calculées. Deux tranches distinctes s’additionnent :
  ne pas employer « dont » si la seconde ne fait pas partie de la première.
- Les secondes conservées par le calcul ne doivent pas disparaître sans
  indication lorsque leur absence rend la somme trompeuse. Les libellés doivent
  distinguer le calcul journalier de l’entreprise du décompte juridique
  hebdomadaire ; ne pas présenter le seuil journalier ou son second palier
  comme imposés par la loi sans texte qui le dit.
- Si l’horaire individuel est incomplet, expliquer en français ce qui manque et
  quel seuil de repli a été utilisé. Ne jamais afficher à l’utilisateur les noms
  de champs de base de données. Pas de balance juridique dans la modale de
  l’horloge ; ne pas attribuer aux textes un défaut de données du planning.

### Droit — balance

- La balance est accessible aussi lorsqu’aucun dépassement n’a été détecté.
  Pour chaque contrôle réellement possible : indiquer la situation observée,
  la règle et sa référence issues de la fiche du pays, puis un résultat limité
  à ce contrôle. Si le pays, le texte, les données ou l’applicabilité sont
  inconnus, le dire et ne pas fabriquer de verdict.
- Ne jamais transformer « plafond journalier non dépassé sur les données
  disponibles » en « toutes les obligations légales sont respectées ». Dire
  ce qui n’a pas été vérifié : notamment semaine incomplète, contexte
  contractuel, éventuelles dérogations et paiement, selon le cas.
- Au Bénin, la référence consultée pour la demande est la loi n° 98-004 du
  27 janvier 1998 portant Code du travail : articles 142 (durée légale
  hebdomadaire hors secteur agricole), 146 (limites et dérogations) et 147
  (paliers de majoration). Source :
  https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf
  Les paliers de jour indiqués à l’article 147 sont hebdomadaires ; une règle
  conventionnelle ou d’entreprise plus favorable peut exister. Ce paragraphe
  documente la recherche : le code doit lire la fiche du pays, sans coder ces
  chiffres en dur ni appliquer automatiquement ce droit à un autre pays.

### Semaine et paie

- Ne jamais mélanger les temps de plusieurs salariés avant de comparer au
  seuil d’un salarié. Ne pas déduire que l’absence d’une ligne pointée prouve
  qu’un jour entier a été chargé : distinguer couverture de la période et
  journées où des données existent. Une semaine partielle est annoncée comme
  telle ; aucune conclusion définitive ne doit en être tirée.
- Ne pas annoncer qu’un chiffre est « payé » ou qu’il constitue un résultat
  définitif de paie sans avoir vérifié le circuit de paie et ses données.
  Une comparaison hebdomadaire est individuelle, rattachée à sa semaine et
  limitée à ses données disponibles ; unités et secondes sont cohérentes.
- Ce chantier ne modifie ni les taux, ni les fiches pays, ni les règles de
  paie ou les données enregistrées sans analyse et validation explicites.

## 4. Recette proposée

1. Deux salariés le même jour : leurs bandes et contrôles hebdomadaires ne
   s’additionnent pas ; filtrer ou ouvrir l’un ne change pas le total de l’autre.
   Deux semaines dans une période : chaque journée est sous sa propre semaine.
2. Cas de la capture : 11 h 30 min 28 s travaillées, seuil 8 h, calcul
   journalier de 2 h à 12 % plus 1 h 30 min 28 s à 35 % ; l’explication ne
   confond pas ces tranches avec le barème légal hebdomadaire. Semaine
   incomplète : aucune conclusion définitive de paie ou de conformité globale.
3. Balance accessible sous et au-dessus du plafond ; résultat et article
   propres au contrôle, source du pays, dérogations et inconnues nommées ; pays
   ou règle absents : pas de chiffre inventé.
4. Horloge sans balance juridique, sans noms de champs techniques, avec
   explication compréhensible des horaires manquants ; fermeture, clavier,
   focus et lecteur d’écran utilisables.
5. Dates aux frontières de semaines, période partielle, lignes absentes,
   secondes, taux et erreurs de chargement testés. Cas nuit, férié, contrat ou
   convention inconnus : pas de conclusion que les données ne permettent pas.
6. Régression des filtres, droits, réglages et sauvegardes ; tests ciblés et
   suite complète, porte ESLint et build. Vérifier la charte sans annoncer un
   succès si l’audit global échoue.
7. Captures de la page et des deux modales à 1440 px en clair et sombre, plus
   mobile ; indiquer si les données sont simulées et les limites de la recette.

## 5. Validation et résultat

- Autorisation de coder reçue après préparation de la fiche. Le moteur de paie,
  les fiches pays et les données enregistrées ne sont pas modifiés.
- Le cumul est individuel et regroupé par semaine ; les sept dates couvertes ne
  prouvent pas que tous les pointages sont clôturés. La modale hebdomadaire ne
  prétend plus présenter un montant payé : elle indique ce qui reste à vérifier.
- Cas de la capture, sources et plafond, absence de pays, mode multi-entreprise,
  semaines multiples, recherche et retour du focus couverts par les tests.
- Suite complète finale : 477 fichiers / 6 782 tests réussis. Lint : zéro
  erreur, huit avertissements ; build réussi.
- Audit global `npm run charte -- --strict` : NON CONFORME (C1, C9, C10).
  Comparé à la base de branche : mêmes trois échecs et mêmes comptes (3 881
  couleurs en dur, 107 ombres floues, 318 rayons hors liste). Aucune conformité
  globale ni autorisation de fusion ne sont déduites du build.
- Captures Chromium 1440 clair/sombre et 390 mobile :
  `docs/captures/heures-sup-droit-calcul/`. Montage isolé avec salariés fictifs,
  pas de session authentifiée ni de vérification de RLS ou de paie réelle.
  Aucun débordement horizontal ni erreur JavaScript dans ces rendus.
- En lançant ce montage, l’analyse de dépendances Vite a signalé un import de
  `chargerTauxHeuresComplementaires` déjà présent dans `payrollService.js` mais
  absent du module importé. Son impact sur l’application complète n’a pas été
  vérifié ; le montage isolé n’exerce pas la paie.
- Aucune dérogation de palette ou de forme introduite.

## 6. En-tête sombre et notifications à lire

- Le fondateur a remplacé le trait défilant : en thème sombre, les deux
  ombres nettes du cadre clignotent vert lorsque l'absence de notifications
  non lues est confirmée, et rouge lorsqu'il en reste. Le feutre sous le titre
  ne change pas. État inconnu ou indisponible : feutre sombre sans clignotement.
  Le mouvement réduit garde la couleur fixe. Les couleurs viennent des jetons,
  sans ombre floue ni modification du bogolan.
- Il a expressément choisi de ne pas afficher de texte visible pour le vert ;
  ce statut par la seule couleur est l'écart C7 DÉR-10. Une annonce en mots
  reste disponible pour les lecteurs d'écran ; elle ne corrige pas la limite
  pour les personnes qui ne distinguent pas les couleurs.
- Près des modules, le lien indique les notifications réellement non lues pour
  le compte et l'entreprise sélectionnée. Il mène au bandeau sans enregistrer
  de lecture. Une erreur de lecture est signalée, jamais assimilée à zéro.
- La liste SQL est limitée à 50 : à cette limite, le lien et le bandeau disent
  « au moins 50 » plutôt que d'affirmer un total exact. Un marquage confirmé
  déclenche une relecture ; les autres onglets sont prévenus sans partager de
  données personnelles. Au retour au premier plan et toutes les 30 secondes
  en page visible, la base est relue pour prendre en compte les autres clients.
  Sans connexion, l'état ne peut pas être confirmé.

## Contraste sombre — retour sur les cadres et raccourcis

Le fondateur demande d'adoucir les contours blancs visibles sur les blocs de
la page en thème sombre et de rendre visibles les boutons, notamment les deux
pictogrammes des raccourcis de calcul. Les contours utilisent un jeton de la
palette sombre ; les icônes claires reposent sur une surface sombre. Les états
et le clignotement du voyant de l'en-tête ne sont pas modifiés. Le thème clair,
les calculs, les autorisations et les données restent inchangés.

Résultat : 53 tests ciblés réussis, build réussi, porte lint sans erreur
(9 avertissements). Les rapports de contraste des jetons sombre sont vérifiés
par test. La charte stricte globale reste non conforme (3 écarts). Une recette
visuelle n'a pas pu être menée : Chromium disponible dans le banc ne démarre
pas faute de bibliothèques système NSS. Pas de captures ni de vérification en
session authentifiée ; ces résultats ne valent pas validation visuelle.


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

## Messager absent malgré les notifications — correctif du 15/10/2026

Le fondateur signale l'absence sur Heures supplémentaires. Reproduit sur le vrai
en-tête EnTeteBento isolé avec deux notifications fictives et mode personnage.
Le bandeau de 76 px garde une bande de colle de 14 px en bas. La réserve du
padding haut (16 px), ajoutée aux 5 px de garde de la colle, laissait moins que
les 44 px requis : aucun emplacement, même pour le petit personnage.

- Seul le domaine heures autorise la mesure de l'espace de papier vide dans le
  padding haut existant ; garde de 8 px sur les bords, obstacles de commandes,
  textes, pays/entreprise, colle et titre/double feutre conservés. Aucun CSS de
  l'en-tête modifié, aucune dimension ou commande déplacée/agrandie.
- Le moteur choisit toujours la plus grande présentation réellement disponible,
  fiche compacte si possible, personnage seul sinon, rien si aucun espace sûr.
  Un panneau ouvert continue de masquer le personnage. Pas de nouvelle marge
  réservée et pas de remplacement du motif.
- Aucune modification des sources, compteurs, permissions, calculs d'heures ni
  des cibles de navigation de notifications. Le messager reste réservé aux
  notifications non lues vérifiables, en mode personnage uniquement.

### Résultat local

Recette Chromium des composants réels, données fictives, clair/sombre à 1440,
1024 et 390 px : présence du personnage dans les six configurations ; fiche
possible à 1024, dessin seul à 1440 et 390 dans le jeu de données utilisé.
Rectangles du cadre, titre, bandeau, zone droite et étage inférieur strictement
identiques entre les deux modes. Pas d'intersection avec les contrôles, le
titre/double feutre ni la colle. Voir `docs/captures/voyants-selection/recette.json`
et les six captures `heures-*`. Ce n'est pas une recette authentifiée de toute
la page ni une vérification de notifications réelles en production.

Tests dédiés : défaut de padding reproduit, emplacement retrouvé sans écriture
DOM/styles, cadre encombré toujours refusé et panneau ouvert toujours refusé.
Build réussi ; porte ESLint sans erreur (9 avertissements existants), contrôle
strict global toujours non conforme aux mêmes compteurs que la base. Travail
local, non déployé à ce stade.

Validation finale de ce chantier : **538 fichiers et 7 200 tests réussis** sur
la suite complète. Build Vite/PWA réussi, lint ciblé propre, porte ESLint à
0 erreur / 9 avertissements préexistants, diff sans erreur d'espacement.
Captures et assertions navigateur conservées dans le dossier de recette cité.
Aucun commit, PR, push ou déploiement effectué pour cette implémentation.

### Retrait du compteur et de sa cloche — 15/10/2026

Demande explicite : ne plus voir le lien « 🔔 2 notifications à lire » sur
Heures supplémentaires, avec le messager comme avec le cadre clignotant.
Le lien compteur vers le tableau de bord est retiré du JSX, dans tous les
modes (cadre, personnage et discret), pas simplement masqué par CSS. Les
sources, annonces accessibles de statut, état du cadre et personnage restent
inchangés. Aucun style, dimension du cadre ou commande métier modifié.

Validation de cet ajustement : 42 tests ciblés réussis sur 7 fichiers, lint
ciblé et diff propres, build réussi. Recette navigateur actualisée en clair et
sombre à 1440/1024/390 : lien et icône absents, messager présent, géométrie de
l'en-tête identique entre modes. Captures `heures-*` actualisées dans
`docs/captures/voyants-selection/`. Les 7 200 tests complets mentionnés plus haut
concernent la version avant ce dernier retrait ; la suite complète n'a pas été
relancée pour cet ajustement. Toujours local, non déployé.

Publication explicitement demandée par le fondateur le 15/10/2026 : inclut le
nouveau modal, le correctif d'espace du personnage et le retrait du lien
compteur/cloche. Porte ESLint revérifiée : 0 erreur, 9 avertissements existants.
Le statut GitHub/Vercel fait foi pour la livraison effective.
