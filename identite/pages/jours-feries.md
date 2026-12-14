# Fiche de page — Jours fériés

Création autorisée par le fondateur (« vas y »), après choix de la maquette 2.

## Identité et référence
- Route existante `/jours-feries`, titre Jours fériés.
- Référence : `docs/maquettes/jours-feries-proposition.png`, option 2 choisie.
- CoqueAdmin et SidebarUnique partagées ; pas de navigation parallèle.
- Motif Lésotho, une seule bande sans texte. Thèmes clair et sombre.

## Structure
En-tête : titre, entreprise/pays lié et ouverture de la fiche pays, année,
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
