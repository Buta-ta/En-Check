# Fiche de page — Mon entreprise

## Identité et périmètre

- Route : `/mon-entreprise`. Page existante, à conserver : seule l'intégration de la sidebar et de son rail communs est demandée.
- Références de la page existante : `maquettes/choix-mon-entreprise.png`, `maquettes/choix-mon-entreprise-retour.png`, `src/pages/MonEntreprise.css`, décisions entérinées du 24/11/2026 dans `identite/DECISIONS-ENTERINEES.md`.
- Références communes : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, `CoqueAdmin`, `SidebarUnique` et `sectionsNavAdmin`.
- La feuille existante, son motif bogolan, sa flèche retour, ses blocs, son contenu et son habillage ne sont pas redessinés. Les thèmes clair et sombre sont pilotés par l'action commune du rail.

## Structure et comportement à préserver

1. Coque partagée : sidebar enfant direct de la coque, rail d'entreprise, registre de navigation et actions communes de thème et de déconnexion.
2. Feuille existante : bande de motif, retour, titre, sélecteur existant du super-administrateur et identité en lecture seule.
3. Règles de temps de travail : valeurs et origines, édition avec confirmation et aperçu d'impact, historique des versions et date d'effet calculée au lundi dans le fuseau de l'entreprise.
4. Modèle proposé, jamais appliqué sans confirmation, et pied avec dernière écriture.
5. Les deux sélecteurs reflètent la même entreprise ; pas de vue consolidée pour une feuille de règles d'entreprise. Un administrateur ordinaire conserve son périmètre, le super-administrateur choisit une entreprise de la liste. Les logos et les liens selon modules passent par les composants communs.
6. Un changement de périmètre est refusé pendant une écriture et demande confirmation avant d'abandonner une édition ; les résultats tardifs de l'ancien périmètre ne doivent pas contaminer le nouveau.

## Formes et interdits

- Conserver les formes, mesures, couleurs à jetons et états de la feuille déjà validée ; aucun nouveau CSS de page ni nouvelle variante visuelle.
- Ne pas modifier les règles métier, les droits, la confirmation du modèle, le calcul de date, les sources de données ou la navigation de retour pour les réinventer.
- Ne pas employer la seule couleur pour communiquer un statut ; ne pas inventer de valeur légale ou appliquer un modèle automatiquement.

## Recette

- La sidebar et son rail apparaissent sur la page normale et en accès refusé ; la feuille et le retour restent présents.
- Les actions communes fonctionnent ; les sections tiennent compte du rôle et des modules.
- Le choix d'entreprise est cohérent entre rail et feuille et ne permet pas d'écrire sur le mauvais périmètre.
- Les états métier existants et les permissions restent couverts par les tests.
- Les deux thèmes et l'adaptation mobile doivent être vérifiés visuellement sans altérer la feuille existante.

## Résultat et portes

- La fiche a été rédigée après le début des modifications : elle n'avait pas été lue avant code.
- Tests ciblés : 23 réussis. Suite complète : 228 fichiers, 3 279 tests réussis. Build Vite réussi avec variables Supabase fictives.
- Porte lint CI : 0 erreur, 7 avertissements existants.
- Audit strict de la charte : non conforme à l'échelle du dépôt (C1, C9 et C10 en écart ; C2 et C6 conformes). Ce travail ne modifie pas le CSS de la page.
- Captures réelles clair et sombre à 1440 px : non réalisées, navigateur système indisponible. La revue visuelle et les portes de fusion du protocole restent à faire ; aucune conformité visuelle n'est déclarée.
- Dérogation : aucune nouvelle dérogation demandée pour cette intégration.

## Extension demandée — résumé d’activité quotidien

- Ajouter, dans la feuille existante et sans réinventer son habillage, un réglage explicite « Résumé quotidien par courriel ». Il est désactivé par défaut, propre à l’entreprise sélectionnée et réversible. L’état doit être nommé, sans couleur seule.
- Informer : 18 h dans le fuseau de l’entreprise, même sans activité ; employés avec adresse de compte vérifiée et administrateurs habilités uniquement. Ce réglage ne modifie pas les autres courriels.
- Les écritures doivent être refusées sans session administrateur active, MFA satisfaite et accès à l’entreprise. Refuser les rôles personnalisés non audités. En cas d’échec ou de changement d’entreprise, ne pas afficher un succès fictif ni réutiliser une réponse tardive.
- Ne pas modifier les règles de temps, le modèle, la navigation ou le motif. Réutiliser les formes et jetons de la page ; vérifier les deux thèmes, le clavier et le mobile. Aucun vrai envoi pendant les tests simulés.

### Résultat de l’extension

- En cours : non déployé, non vérifié visuellement, aucun envoi planifié activé.

- Phase de test du résumé : le réglage est séparé par entreprise et désactivé par défaut. Le texte indique la phase de validation et les retards ou absences possibles lorsque le quota est atteint. Le cron demeure suspendu jusqu’à la publication de cet avertissement ; les captures du changement restent à valider.

### Courriel du résumé — demande de mise en forme

- Le fondateur demande le style brut adouci à double feutre pour les courriels du résumé. Conserver les chiffres, les périmètres et le texte sans activité, avec une version texte ; aucun nouveau destinataire ni envoi automatique. Le rendu HTML doit échapper les données et rester lisible sans images.

- Résultat : gabarit HTML du résumé préparé, valeurs échappées et mention d'absence d'activité ; version texte conservée. Aucun changement d'activation du résumé automatique ni essai d'envoi réel.

### Correctif — enregistrement du résumé quotidien

- L'identifiant de l'entreprise reste non modifiable : enregistrer le seul booléen sur une ligne existante, ou créer la ligne au premier réglage. Ne pas élargir les droits SQL pour contourner l'erreur d'upsert.
- En cas de conflit concurrent ou d'erreur, ne pas afficher de succès et demander un rechargement. Les permissions, la MFA et l'isolation par entreprise restent inchangées.
- Validation : tests ciblés UI et SQL simulé ; une activation avec une session administrateur réelle reste à confirmer après publication.

## Correctif demandé — réglage des voyants

- Conserver l'accès depuis l'en-tête de Mon entreprise mais raccourcir le bouton,
  lui donner une icône de cloche et l'espacer de « Mes informations ».
- Centrer la fenêtre native sur le bureau ; conserver le voile, le focus modal,
  Échap et le retour au bouton déclencheur. Sur petit écran, appliquer la feuille
  plein écran de D-020. Préserver le défilement lorsque la hauteur manque.
- Remplacer la case visuelle par un interrupteur nommé avec état écrit activé ou
  désactivé. Conserver le stockage personnel par compte et navigateur, la gestion
  d'erreur et la priorité à `prefers-reduced-motion`.
- Expliquer les cadres concernés (Heures supplémentaires, Pointages, Retards,
  Absences, Planning), les notifications non lues de la cloche, les états rouge,
  vert et neutre et le fait que les couleurs restent fixes quand l'animation est
  désactivée. Aucun changement aux données, aux notifications ou aux droits.
- Utiliser les jetons, les formes du kit et la modale D-020 ; vérifier clavier,
  stockage, clair/sombre et petit écran.

### Résultat du correctif des voyants

- Fenêtre native centrée, feuille plein écran sur mobile, interrupteur avec état
  écrit, détails des cinq pages et des trois états, bouton compact à icône séparé.
- 29 tests ciblés réussis, build et porte lint CI réussis (9 avertissements).
- Chromium : placement, séparation des boutons, clair/sombre, mobile, Espace,
  Échap, retour du focus et persistance vérifiés sur un montage isolé, sans
  session connectée. Captures 1440 px :
  `docs/captures/mon-entreprise-voyants/light.png` et `dark.png` ; ces captures
  montrent le composant réel dans un montage de page simplifié, pas une session
  réelle ni une certification de l'ensemble de la page.
- Charte stricte : non conforme à l'échelle du dépôt (C1, C9 et C10 en écart) ;
  le rapport n'est pas une validation globale. Pas de modification des droits,
  des notifications ni des données d'entreprise.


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

## Modal des voyants — maquette 2 retenue (15/10/2026)

Demande explicite du fondateur : implémenter la maquette 2 sélectionnée après
comparaison de deux images. Réorganiser la fenêtre avec des boutons toggles et
montrer le personnage choisi, en prévision d'un choix futur entre personnages.

- Trois toggles exclusifs « Cadre / Messager / Discret », avec état pressé et
  coche, sans préférence indépendante supplémentaire. La même clé personnelle
  reste compatible avec les valeurs précédentes et isolée par compte.
- En mode Messager : aperçu de 240 px du vrai composant articulé et de son logo
  officiel, bouton « Tester le salut » (1 800 ms, réduction du mouvement
  prioritaire), vignette du messager sélectionné. Deux emplacements « Bientôt »
  sont désactivés : aucun nouveau personnage réellement disponible n'est promis.
- L'aperçu commence en pose finale, sans jouer/consommer la séquence métier
  d'arrivée du personnage. Le test du salut ne lit/modifie aucune notification.
- Exemple de message explicitement désigné comme exemple ; explication séparée
  du clic fiche (consulter) et du clic personnage (saluer), sans marquage lu.
- Légende du cadre repliée en `details/summary`, accessible au clavier. Les trois
  couleurs conservent leur libellé Rouge/Vert/Neutre ; explication des cinq pages
  et de la zone libre conservée, sans long bloc au-dessus de la sélection.
- Habillage du modal rendu autonome dans PreferenceVoyantsModes.css : jetons,
  papier, contours, ombres dures, dialogue natif centré, largeur large du kit ;
  plein écran mobile, défilement si nécessaire. Ni la feuille Mon entreprise,
  ni ses réglages métier ne sont redimensionnés ou réorganisés.

### Résultat local

Captures des vrais composants : `docs/captures/voyants-selection/`, clair et
sombre à 1440 et 390 px ; salut en mouvement normal dans une capture distincte.
Tests navigateur : aperçu chargé, contrôles exclusifs et stockage, emplacements
futurs désactivés, légende dépliable, Échap et bouton Fermer avec retour au
bouton déclencheur. Navigation Tab native du dialogue : les commandes derrière
la fenêtre restent inaccessibles ; le navigateur peut faire un arrêt sur son
chrome avant de revenir au premier contrôle. Vérification à 390 × 640 : pied
atteignable par défilement, aucun débordement horizontal du dialogue.

Recette isolée avec composants réels, sans session administrateur : ni les
captures ni l'exemple de notification ne sont des données d'entreprise réelles.
Build et porte ESLint réussis (0 erreur, 9 avertissements existants). Audit
strict global non conforme C1/C9/C10 préexistant, compteurs identiques au HEAD :
3 897 couleurs en dur, 105 ombres floues, 314 rayons hors liste. Aucun nouvel
écart de ces contrôles ajouté. Aucune conformité globale revendiquée.
Correction locale non déployée à ce stade.

Validation finale de ce chantier : **538 fichiers et 7 200 tests réussis** sur
la suite complète. Build Vite/PWA réussi, lint ciblé propre, porte ESLint à
0 erreur / 9 avertissements préexistants, diff sans erreur d'espacement.
Captures et assertions navigateur conservées dans le dossier de recette cité.
Aucun commit, PR, push ou déploiement effectué pour cette implémentation.

Publication de ce chantier explicitement demandée par le fondateur le
15/10/2026, avec le correctif du messager des heures et le retrait du lien
compteur. Porte ESLint revérifiée : 0 erreur, 9 avertissements préexistants.
Le statut GitHub/Vercel fait foi pour la livraison effective.
