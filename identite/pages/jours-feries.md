# Fiche de page — Jours fériés

Création autorisée par le fondateur (« vas y »), après choix de la maquette 2.

## Identité et référence
- Route existante `/jours-feries`, titre Jours fériés.
- Référence : `docs/maquettes/jours-feries-proposition.png`, option 2 choisie.
- CoqueAdmin et SidebarUnique partagées ; pas de navigation parallèle.
- Motif du bloc supérieur : cadre bogolan complet, maquette informative 1
  `docs/maquettes/feries-bloc-informatif-bogolan.png`, choisie puis autorisée
  (« code moi ça »). Remplace la bande Lésotho autonome ; texte sur feuille
  intérieure uniquement. Thèmes clair et sombre.

## Structure
Bloc encadré : sceau calendrier, titre/sous-titre, entreprise, pays, année et
prochain jour réel ; pied avec indication de périmètre et lien fiche pays.
Pas de titre/contexte dupliqué sous le bloc. Commandes conservées : année,
Ajouter un jour (seule action principale). Filtres Tous/Pays/Entreprise et
recherche. Registre annuel regroupé par mois à gauche. À droite : aperçu de
calendrier, prochaine fête, synthèse et sources. Sur mobile : une seule colonne.

## Formes et mesures
Boutons Pleine/Contour ; champs Cadre ; badges Pilule avec libellé ; liste à
filets et repères de date ; tuiles chiffre+repère ; carte pour sources et erreur.
Double feutre et ombres dures. Couleurs exclusivement issues des tokens partagés.
Corps 14px, légendes 11px ; espacements 4/8/12/16/24/32 ; rayons 6/8/12/999.
Toggles, jamais de cases à cocher. Dialogues <=8 champs, deux actions de pied.

## Contrat métier
Pays lu sur l’entreprise active (country_code normalisé), aucun sélecteur de
pays libre ni consultation de toutes les fêtes sans entreprise. Fériés de ce
pays uniquement + ajouts de cette entreprise, même si le pays de ces ajouts est
ancien ou absent. Fêtes globales étrangères et sans pays exclues, y compris
lorsqu’un ancien override les activait. Aucune suppression des données stockées.
Sans pays : pas de fêtes globales, message explicite ; ajouts propres conservés.
Les lectures échouées sont signalées, jamais maquillées en liste vide valide.

Calendrier pays rattaché à la fiche existante, sans recopier les lois ni inventer
de dates lunaires. Les données juridiques existantes ne sont pas requalifiées en
preuves vérifiées. Créations/éditions/suppressions propres filtrées entreprise,
activation des fêtes du pays via overrides existants. Le superadmin choisit une
entreprise dans la sidebar ; pas de mode catalogue global sur cette page.

## Recette
- Aucune fête globale d’un autre pays, sans pays ou d’une autre entreprise.
- Rechargement et changement rapide d’entreprise sans données périmées.
- Origine et état exprimés en mots ; clavier et thèmes utilisables.
- Recherche, année, calendrier, création, modification, suppression et toggles.
- 1440 clair/sombre et mobile sans débordement ; tests et build ; audit charte
  exécuté et limites documentées, sans annoncer de conformité non démontrée.

## Résultat
- 219 tests ciblés verts / 13 fichiers ; build Vite/PWA réussi.
- ESLint ciblé page/dialogue/services/calendrier/tests et diff check propres.
- Chromium 1440 clair/sombre, 1024, 390 et 320 : pas de débordement global ni
  erreur JS ; filtres, recherche, année, fiche pays/Échap et CRUD contrôlés.
- Captures et limites : `docs/captures/jours-feries-fiche-pays/`.
- Recette sur vraie page/service/sidebar avec base simulée, pas une session
  authentifiée ni une vérification de RLS ou de contenu légal de production.
- Audit charte global strict NON CONFORME, mêmes statuts que la base `ccd277f` :
  2 PASS, 3 FAIL ; valeurs distinctes de texte 69 → 67, aucune nouvelle valeur
  distincte de marge/rayon. Pas de conformité globale annoncée.
- La fiche a été créée sur autorisation explicite avant code. Aucun droit
  ajouté ni règle juridique inventée ; rattachement du calendrier existant.
- Pas de dérogation de palette ou de forme introduite. Sidebar partagée
  conservée, ses écarts historiques ne sont pas corrigés dans ce lot.

## Résultat — bloc informatif bogolan, maquette 1

- Bande autonome retirée ; bloc encadré sur quatre côtés, sceau calendrier et
  informations issues du registre. Titre et contexte non dupliqués ; commandes
  année/ajout conservées sous le bloc. Le lien ouvre la fiche pays existante.
- Deux tests supplémentaires (prochain jour réel/année, chargement/erreur),
  81 tests / 5 fichiers verts ; build et lint ciblé réussis, diff check propre.
- Chromium 1440 clair/sombre, 1024, 390, 320 et nom long : pas de débordement
  global ni erreur JS ; année, fiche pays, ajout et Échap testés.
- Preuves : `docs/captures/feries-bloc-informatif-bogolan/` ; vrais composants,
  données fictives et lectures auxiliaires simulées, pas de session authentifiée.
- Audit charte strict global NON CONFORME ; mêmes statuts que `b701621`.
- Aucun changement de droits, service, données ou calcul juridique.

## Ajustement demandé — dimensions Heures supplémentaires

Réduire uniquement le bloc informatif validé, sans changer ses informations ni
son motif. Référence mesurée : `EnTeteBento` sur Heures supplémentaires, largeur
92,2 % plafonnée à 1400 px (96 % mobile), hauteur habituelle 187 px. Diminuer
sceau et espacements, garder titre et informations sur un même rang tant que
l’espace le permet ; hauteur libre si nom long/mobile, sans masquage de contenu.
Aucun changement métier ni modification de la page Heures supplémentaires.

### Résultat — dimensions

82 tests ciblés verts / 5 fichiers, build et lint ciblé réussis, diff check
propre. Comparaison Chromium des deux vrais composants : 187 px de haut pour
les deux à 1440 et 1024, même largeur à moins d’un pixel sur toutes les tailles
vérifiées. Mobile/nom long : hauteur libre et réduite, aucun texte masqué.
Clair/sombre, 1024, 390, 320 et nom long sans erreur JS ni débordement.
Preuves : `docs/captures/feries-dimensions-heures-sup/` ; montage isolé, données
fictives. Audit strict global NON CONFORME, statuts identiques à `b40b6e5`.

## Loading — « Le calendrier partagé », scène 2 choisie

Choix utilisateur : cinq collègues dans une cour, dont obligatoirement un homme
noir et une femme noire, avec trois collègues d’autres origines. Conserver les
pixels de l’illustration choisie, pas une nouvelle scène. Réutiliser réellement
EmployesLoadingScreen : marque, carte, progression, étapes, bouton Passer et
CarteCouvertureChargement animée des deux côtés (FR/BJ/CG/SN seulement).
Scène complète non recadrée ; adaptation au format carré de l’image source.
Décor fixe, mouvements doux des silhouettes/feuille et cases se teintant sans
approbation automatique. Réduction du mouvement = image complète fixe. Erreur
image/calque = repli sans blocage. Progression liée aux lectures, jamais 100 %
avant leur résultat. Passer ne termine que l’introduction, pas les requêtes.

### Résultat — loading calendrier partagé

Composant Employés et fond géographique réellement réutilisés, illustration
choisie conservée en entier au centre du plateau 16:9. Source carrée 2048 px,
WebP livré 1024 px ; huit calques pour décor, cinq silhouettes et deux feuilles.
Décodage atomique/repli fixe, mouvement réduit sans délai décoratif, introduction
2600 ms comme Employés. Aucun défilement artificiel des étapes : les quatre
groupes sont terminés ensemble sur la lecture agrégée réelle. Passer n’écourte
jamais une lecture ; erreur réseau immédiatement visible. Année/filtres conservés
après relecture grâce au registre monté mais caché pendant le loading.

92 tests ciblés verts / 6 fichiers ; build et lint ciblé réussis. Neuf captures
Chromium (clair/sombre, 1024, 390, 320, nom long, réduit, prêt, référence Employés),
sans débordement horizontal ni erreur JS. Montage isolé avec noms/état simulés,
pas de session authentifiée. Preuves et limites :
`docs/captures/feries-loading-calendrier-partage/README.md`.
Audit strict global NON CONFORME, statuts identiques à `901732a`.
Aucun changement du compactage validé ni des services ou contrats métier.

## Correction — laisser voir l’animation

Retour utilisateur : chargement trop rapide, illustration imperceptiblement
animée. Remplacer localement l’introduction de 2600 ms par 7000 ms **à partir du
décodage de tous les calques**, pour voir un cycle 4,8 s et le dernier départ
à 2 s. Ne pas ralentir les requêtes ni inventer une progression. Mouvements plus
lisibles, même scène et même carte. Passer reste immédiat dès les données,
réduction des mouvements sans attente décorative, erreur de calque sans délai
inutile, attente de médias bloqués bornée à 12 s. Annulation des timers au
changement d’état et démontage ; aucune modification du loader Employés partagé.

### Résultat — durée visible

97 tests verts / 6 fichiers, build et lint ciblé réussis. Chromium réel : scène
visible environ 7000 ms après décodage en clair, sombre, mobile et avec calques
retardés de 3500 ms ; matrices CSS distinctes à deux instants (mouvement effectif).
Passer pendant lecture en cours et préférence réduite vérifiés. Aucun overflow
horizontal ni erreur JS. Montage isolé avec données simulées, pas de recette
production/RLS. Captures et mesures : `docs/captures/feries-loading-duree/`.
Audit strict global NON CONFORME, statuts inchangés par rapport à `79a2f667`.

## Correction demandée — zooms, pas de pause à 100 %

Le fondateur préfère les zooms sur les personnages et juge les 7 s trop longues,
notamment quand le compteur est déjà à 100 %. Nouvelle priorité : parcours caméra
sur l’illustration choisie (duo de gauche, femme noire centrale, duo de droite,
retour d’ensemble), sans pivots des silhouettes. Introduction brève plafonnée à
2200 ms depuis montage, jamais prolongée par le chargement d’images. Lectures
plus longues : attendre les données, sans délai supplémentaire à leur réception.
La suppression du pourcentage et de la barre avait été une interprétation de
l’agent, non demandée par le fondateur : elle est annulée ci-dessous. Carte/fond partagés
conservés, options par défaut inchangées pour Employés et les autres pages.
Passer, erreurs et réduction des mouvements restent prioritaires.

### Résultat — zooms et ouverture courte

Parcours caméra sur la scène entière, les rotations/calques ne sont plus utilisés.
2200 ms au total, indépendamment des images ; données lentes : sortie dès leur
arrivée sans délai rejoué. Pourcentage et barre retirés localement, sans inventer
une progression ni changer le compteur des autres pages. Préférence réduite et
Passer conservés. 97 tests verts / 6 fichiers, build/diff check réussis. Lint des
composants spécifiques vert ; quatre erreurs préexistantes du composant Employés
partagé, mêmes règles/messages avant et après, aucune erreur ajoutée.
Recette Chromium clair/sombre/mobile 390/320, plans caméra gauche/centre/droite,
images lentes et données lentes ; aucun débordement horizontal ni erreur JS.
Montage isolé avec données simulées, pas de validation RLS/production.
Preuves : `docs/captures/feries-loading-zooms/README.md`.
Audit strict global NON CONFORME, statuts identiques à `21a5557f`.


## Correction explicite — rétablir le pourcentage

« Remets le pourcentage. Je n’ai pas demandé de l’enlever. » Rétablir le
pourcentage et sa barre en retirant uniquement l’option locale qui les masquait.
Conserver les zooms sur les personnages, l’introduction courte de 2200 ms,
Passer, les erreurs et la préférence de réduction des mouvements. Aucun autre
changement de présentation, de timer, de données ou de logique métier.

### Résultat — pourcentage rétabli

Une seule ligne de production retirée (`afficherProgression={false}`), sans
changer les zooms ni les 2200 ms. 97 tests verts / 6 fichiers ; build, lint du
composant et diff check réussis. Chromium 1440 clair/sombre, 390 et état prêt :
compteur/barre visibles (8 % en attente, 100 % après données), zoom conservé,
aucun débordement horizontal ni erreur JS. Montage isolé, états simulés, pas de
validation production/RLS. Preuves : `docs/captures/feries-loading-pourcentage/`.
Audit strict global NON CONFORME (2 PASS / 3 FAIL / 7 MANUEL / 3 N/A).
