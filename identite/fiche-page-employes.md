# Fiche de page — Employés

> Contrat de la PR B (D-021 : Employés avant le dashboard). Rien n'est codé
> tant que cette fiche n'est pas lue. Référence de squelette : planche 25
> (page de paie en peau D) — « les dix-huit formes entérinées (D-017). Aucun
> composant n'a été inventé ».

## 1. Identité de la page

| Champ | Valeur | Décision |
|---|---|---|
| Route | `/employes` (liste) · `/employes/:id` (fiche) | |
| Nom affiché | Employés | |
| Motif (bande) | **zoulou** (`employes-zoulou.webp`) | D-004 |
| Position du motif | bandeau **76 px** en haut, bordure 1 px, marge 10, jamais étiré, jamais de texte dessus | D-003 |
| Thèmes | clair par défaut + sombre (1 bouton, lune/soleil) | D-005 |

## 2. La structure (du haut en bas — squelette planche 25)

| # | Bloc | Contenu | Règle |
|---|---|---|---|
| 1 | Bandeau motif | `PageCulturalBand` motif = `zoulou` | D-003 : 76 px, pas de texte dessus (C3/C5) |
| 2 | Titre + sous-titre | « Employés » h1 20 px/700 · « N employés · M équipes » 14 px | D-013 |
| 3 | Actions | **une seule** action de poids maximal : « NOUVEL EMPLOYÉ » (bouton **pleine**). Secondaire : contour — jamais deux pleines | D-013 |
| 4 | Tuiles | 3 tuiles « chiffre + repère » (période obligatoire) : Présents · Retards · Absents | D-017 : tuile chiffre + repère ; chiffre mono, le repère porte la période |
| 5 | Message | Fiche (alerte datée) si un retard dépasse le seuil ; bandeau (succès) après une action | le mot est obligatoire — « retard » s'écrit, pas un point rouge seul (C7) |
| 6 | Filtres | Requête (champ **cadre** h40 r6) + statut (badge **pilule** cliquable) | 1 action par écran |
| 7 | **Annuaire** | tableau **filets** : lignes 34 px, pas de zébrures, **25 lignes/page**, 1 action par ligne (ouvrir la fiche) | Kit v1.3 |
| 8 | Onglets secondaires | Équipes (cartes + pilules) · Tâches (kanban + tampons) — sous la même bande, mêmes 18 formes | D-017 |

Le mot « retard » est **toujours écrit** (badge pilule « Retard · 12 min »),
jamais un point de couleur seul (C7, veto).

## 3. Les formes autorisées (sur les 18)

| Objet | Forme retenue | Où / pourquoi |
|---|---|---|
| Bouton | Pleine (1×) « NOUVEL EMPLOYÉ » — aucune secondaire sur la vue principale ; état vide : contour « Tout montrer » | 1 action de poids maximal (D-013) |
| Champ | Cadre | la recherche |
| Badge | Pilule — statut courant (Présent / Retard / Absent · le mot + la durée) | statut changeable |
| Badge | Tampon — statut figé (Sorti, Férié) | seul le tampon porte un statut figé (D-017) |
| Message | Fiche — alerte datée (retard > seuil) · Bandeau — succès fugace | |
| Tableau | **Filets** — l'annuaire, 25 lignes/page | liste longue |
| Tuile | Chiffre + repère (jour) | les 3 compteurs du haut |

**Interdit sur cette page** :
- [x] une tuile bento hors accueil (D-014) — la fiche employée bento reste en D-023
- [x] un badge onglet (statut provisoire) — les statuts ici sont courants ou figés
- [x] une couleur seule pour dire « retard » (C7) — le mot est obligatoire
- [x] un troisième bouton d'action sur une ligne de tableau (D-017)
- [x] une modale de plus de 8 champs (D-020) — la création reste la modale existante (dérogation modales, D-019 : dernières à redeviner)

## 4. Les mesures (valeurs exactes)

| Élément | Valeur | Échelle |
|---|---|---|
| Titre h1 | 20 px / 700 | D-013 |
| Corps | 14 px / 400 | D-013 |
| Micro (légendes, badges, compteur de pagination) | 11 px / 400 | D-013 |
| Espacements | 4 / 8 / 12 / 16 / 24 / 32 / 48 | D-013 |
| Rayons | 6 (champ, bouton, carte) · 8 (message, carte) · 11 (tampon) · 12 (tuile) · 999 (pilule) | D-016 |
| Bouton | h36 · capitales 700 / 9,5 px · espacés 1,3 · aplat `var(--charte-aplat)` | D-016 |
| Champ | h40 · rayon 6 · focus 2 px encre · le mot d'erreur dessous | Kit v1.3 |
| Badge | h20 · rayon 999 · le mot = la donnée | Kit v1.3 |
| Tableau | lignes 34 px · filets 1 px · pas de zébrures · 1 action/ligne · **25 lignes/page** | Kit v1.3 |
| Tuile | rayon 12 · padding 24 · valeur mono 20 px/700 | D-014/D-017 |
| Carte | rayon 8 · padding 16 | Kit v1.3 |
| Bandeau motif | 76 px · bordure 1 px · marge 10 | D-003 |

Matricules, heures, minutes : **IBM Plex Mono**, chiffres tabulaires (D-006).

## 5. Les états

| État | Ce qui s'affiche | Règle |
|---|---|---|
| Chargement | squelette filets, sans chiffre inventé | |
| Vide | « Aucun employé » + 1 action « NOUVEL EMPLOYÉ » | D-008 : illustration + phrase + action |
| Erreur | message carte : « une erreur est survenue » + 1 action « RÉESSAYER » | jamais une barre seule |
| Données | tableau 25 lignes + pagination « 1–25 sur N » 11 px | |

## 6. Captures (obligatoires avant merge)

| Fichier | Vue |
|---|---|
| `docs/captures/employes-clair.png` | 1440 px, thème clair, annuaire |
| `docs/captures/employes-sombre.png` | 1440 px, thème sombre, annuaire |

## 7. Notation

| Porte | Résultat |
|---|---|
| C1–C12 (`npm run charte`) | __ / 12 |
| V1–V5 (captures, 0 ou 8, doute = 0) | __ × 8 |
| Total | __ / 100 — seuil de fusion : **85** |

## 8. Dérogations

| D-0xx | Objet | Raison | Date |
|---|---|---|---|
| D-023 | la fiche employée (modale bento #228) reste en ancien style | les modales sont redevinées en dernier (D-019) | 18/11/2026 |
| D-019 | la modale de création d'employée garde son habillage actuel | idem — modales en dernier | 18/11/2026 |

## 9. Déclaration

- [ ] Fiche lue et remplie avant code
- [ ] `npm run charte` exécuté — résultat collé ici
- [ ] 2 captures 1440 px (clair + sombre)
- [ ] Aucune décision contournée silencieusement
- [ ] Signé : agent En-Check — Date : 19/11/2026

## 10. Leçon de la régression du 18/11 (fix en prod, `aece9b0` → prod)

La page est partie en prod cassée : bande Zoulou tronquée, sidebar invisible,
moitié droite sombre, message écrasé sur 50 px. Trois causes, toutes
structurelles — aucune n'avait passé les gates :

| # | Cause | Correction |
|---|---|---|
| 1 | **Collision de nom de classe** : la coque de page portait `empv2-page`, classe déjà utilisée par les boutons de pagination (`display: inline-flex; height: 28px`). La coque entier est devenue une boîte inline resserrée : la bande (`width: 100%`, `flex-shrink: 0`) l'a occupée en entier, la grille a déborder à droite sur le fond du `body`. | La coque s'appelle **`empv2-coque`**, les boutons de pagination **`empv2-pagbtn`**. Règle : **une classe = un élément** ; les classes de page (`empv2-coque`, `empv2-layout`, `empv2-main`, `empv2-sidebar`) ne servent qu'à la page. |
| 2 | **Variables de la barre manquantes** : cette page n'est pas dans `.encheck-dashboard`, qui est le seul endroit qui définit `--sidebar-*`. Sans elles, `.nav-panel` est transparente et son texte (encre foncée) est illisible sur le fond sombre. | `--sidebar-*` sont posées sur `.empv2-coque` (mêmes liaisons que le dashboard, tokens `--charte-barre*`, D-018). |
| 3 | **Échappements littéraux** : `aujourd\u2019hui` affiché tel quel dans les tuiles (le JSX contient le texte brut, pas une chaîne JS échappée). | L'apostrophe réelle (`aujourd'hui`), jamais `\u2019` en dur. |

Le canvas de la coque est `var(--charte-sable)` avec `!important` : il bat le
canvas `pt-canvas` du shell `.pointages-afrotech-shell` (importé via
l'écran de chargement), qui n'existe qu'en clair et n'a pas de
`data-theme` posé sur cette coque.

Preuves : `docs/regression-employes.png` (prod cassée, capture utilisateur),
`docs/verify-base.png` (le même bug reproduit en harnais),
`docs/verify-fixed.png` (corrigé, 1456 px, thème sombre).


## 9. Coffre RH de l’entreprise — maquette retenue

Contrat complémentaire du 15/10/2026, branche `arena/22474699-en-check` :
le responsable a choisi la première maquette puis demandé « telle quelle,
n’oublie pas le double feutre ». Référence conservée :
`docs/design/coffre-rh-maquette-retenue.png`.

Structure approuvée : en-tête et onglets persistants ; notification des demandes
de tous les employés ; deux panneaux documents/destinataires ; partage explicite ;
récapitulatif et deux actions au maximum dans le pied. L’entrée se trouve dans
l’en-tête de l’annuaire, sans passer par une fiche individuelle.

Formes et mesures : fenêtre de travail 1040 px maximum (adaptée à la maquette
approuvée à deux colonnes, plutôt qu’un formulaire D-020 de 760 px), titre 20 px,
corps 14 px, légendes 11 px ; contours actifs `--charte-trait` ; double feutre en
ombres dures 3/7 px sur le cadre et 2/4 px sur les panneaux ; champs rayon 6,
panneaux et fenêtre rayon 8 ; palette et polices exclusivement issues des jetons.
Le modal n’ajoute pas de deuxième bande culturelle à la page Employés.

États vérifiés : chargement, vide, erreur avec reprise, demandes à traiter,
décisions approuvées/refusées, sélection filtrée, fichier ajouté/retiré,
envoi bloqué sans fichier ou destinataire, envoi en cours, échec partiel avec
reprise sans duplication. Les documents restent privés sauf partage explicite.

Le compteur correspond aux demandes **en attente**, pas à un état « lu/non lu ».
Aucun filtre salarié n’entre dans la requête globale et aucun droit serveur
n’est assoupli. Fenêtre remontée avec une nouvelle clé lors d’un changement
d’entreprise : fichiers, destinataires et demandes ne passent pas d’une
entreprise à l’autre.

### Résultat

Captures Chromium clair/sombre à 1440 px et mobile à 390 px :
`docs/captures/coffre-rh/`. Composant réel, réponses réseau de test, pas une session
production. Double feutre présent, pied visible et pas de débordement horizontal
sur mobile. Recette, mesures et limites détaillées dans le README des captures.

L’audit strict du dépôt reste rouge sur ses trois écarts préexistants ; comparaison
avec la base : aucune couleur en dur, ombre floue ou rayon hors liste ajouté.
Aucune note globale de conformité n’est inventée.

## 10. Reprise des trois onglets — références remplacées

Contrat complémentaire du **15/10/2026**, branche `arena/92df57bd-en-check`.
Le responsable a retenu **l’option 2 pour chacun des trois onglets**, puis demandé
le code fidèle à ces images. Cette décision remplace le dessin et les mesures
de la section 9 (pas uniquement le formulaire d’envoi).

Références de travail ignorées par Git :
`maquettes/coffre-rh-reprise/01-coffre-entreprise.png`,
`02-documents-rh.png`, `03-demandes-correction.png`.

- **Un seul modal** `EnterpriseHrVaultModal`, également utilisé par l’adaptateur
  de route et la fiche individuelle. Aucun retour du bouton Gestion documentaire.
- Coffre : largeur max. 1224 px, dossiers à gauche, registre à droite ; recherche,
  filtres, sélection, actions groupées et pagination dans le registre.
- Envoi : largeur max. 920 px, deux cartes de même largeur, partage explicite et
  résumé/action dans le pied.
- Corrections : largeur max. 1064 px, liste/détail 39/61, comparaison des valeurs,
  note employé et réponse avant approbation/refus. Données globales sans sélection.
- Double feutre **fin** sur les cadres, filets intérieurs 1 px (les gros contours
  noirs imbriqués de la version précédente sont expressément rejetés).
- Titres 20 px, corps 14 px, légendes 11 px, palette et fontes des jetons.
  Champs rayon 6, cartes 8, toggles/pastilles 999. Aucun effet de flou.
- Les coches résiduelles des images générées ne sont pas reproduites : toutes
  les sélections et tous les partages utilisent des **toggles** nommés.

### Résultat de la reprise

Captures du **code réel**, sur données fictives isolées :
`docs/captures/coffre-rh-reprise/` (trois onglets, clair/sombre à 1440 px et
mobile à 390 px). Comparaison visuelle effectuée avec les trois références.
Les photos ne sont affichées que si elles existent dans les données ; sinon,
initiales. Aucun chiffre, nom ou document de la maquette n’est codé en production.
Le pied reste accessible ; le tableau défile horizontalement sur petit écran.

La suppression du CSS de l’ancien hub réduit les écarts historiques C1/C9/C10 :
4084 → 3990 couleurs en dur, 109 → 107 ombres floues, 341 → 328 rayons hors liste.
Le dépôt reste globalement NON CONFORME ; aucun nouvel écart de ces catégories.
Validation ciblée : 70 tests verts sur neuf fichiers, build Vite/PWA réussi ;
ESLint sans erreur (un avertissement préexistant dans Employes.jsx).
Pas de note globale ni de validation de session production revendiquée.

## 11. Correctif photos et nom des fiches — 15/10/2026

Demande : afficher les photos de profil dans Documents RH ouvert depuis une fiche,
et faire suivre le nom configuré pour Employés jusqu’au titre de la fiche et de son
modal. Branche `arena/10a9e98a-en-check`.

La lecture des personnes inclut désormais `photo_url`. L’avatar RH réutilise
`EmployeeProfilePhoto` : recadrage carré/circulaire sans déformation, initiales
si la photo manque ou si son chargement échoue. Aucun nouveau composant visuel.
La page individuelle transmet le vocabulaire à l’édition et partage avec elle
`titreFicheEmploye` ; le nom personnalisé est conservé tel quel.

Captures réelles sur données fictives : `docs/captures/coffre-rh-photos/`.
79 tests ciblés verts, build réussi, ESLint des sources modifiées sans écart.
L’audit charte global reste non conforme sur sa dette historique.

## 12. Actions d’en-tête compactes — 15/10/2026

Demande du responsable : réduire les quatre contrôles date / Documents RH /
Exporter / Ajouter une personne après constat d’un bloc trop volumineux.
Branche `arena/9845c057-en-check`.

Règles limitées à `.empv3-entete` : hauteur 36 px, padding horizontal 12 px,
texte `--charte-taille-bouton`, espacement interne 4 px. Les actions se partagent
une ligne si possible ; suppression du 100 % de largeur sur l’ajout à 1024 px.
Titre, compteur, motif, pancarte, double feutre et actions métier conservés.

Captures clair/sombre à 1440 px et contrôles 1180/1024/390 px :
`docs/captures/employes-entete-compact/`. Le README précise le montage isolé et
les mesures avant/après. 28 tests ciblés verts, build réussi. Audit charte global
toujours non conforme sur la dette historique, pas de nouvel écart couleur/flou/rayon.

## 13. Reprise après rejet du compactage — 15/10/2026

Le compactage précédent ne corrigeait pas la disposition : les deux règles
1180 px remettaient la pancarte seule au-dessus. Elles sont supprimées.
Le corps réserve trois colonnes équilibrées (titre / espace pancarte / actions),
alignées sur le même centre vertical ; pancarte centrée dans l'en-tête et non
plus accrochée sous celui-ci. Le titre suit la largeur disponible et les boutons
gardent leur hauteur 36 px, avec padding horizontal réduit à 8 px. Sous 480 px
utiles seulement, les actions passent sous titre/pancarte pour rester accessibles.

Les contacts des cartes annulent explicitement leur ancienne direction colonne :
liens de largeur intrinsèque, en rangée avec retour à la ligne, sans modifier les
liens métier ni les colonnes de la grille. Pas de réduction globale du zoom.

### Résultat

Captures et mesures navigateur : `docs/captures/employes-alignement/`.
Sept largeurs, colonne latérale simulée 224 px ; centres égaux et sans chevauchement
pour les trois zones sur bureau/tablette, aucun débordement horizontal.
À 1180 px : en-tête 356 → 188 px, carte test 347 → 279 px. À 1440 px : en-tête
172 px inchangé mais trois zones désormais alignées. Montage sur données fictives,
non validation d'une session authentifiée de production.
149 tests ciblés verts, build réussi. Audit strict global toujours NON CONFORME ;
ne pas annoncer de conformité globale ni de validation de production.

## 14. Réduire les quatre KPI — 15/10/2026

Demande explicite : cartes Effectif, Présents, Comptes de connexion et En retard
trop larges et trop hautes. Correction locale via un conteneur `.empv3-kpis` :
rangée plafonnée à 1120 px, quatre colonnes au-dessus de 900 px utiles ; deux
colonnes plafonnées à 600 px, une plafonnée à 360 px sous 480 px utiles.
Padding 12 px, gap 4 px, icônes 24 px et chiffres 32 px. Suppression de la
hauteur minimale du pied et réduction de l'étincelle à 16 px. Aucun texte,
calcul, filtre ou détail de source retiré ; pas de hauteur fixe sur les cartes.
Double feutre conservé, planning et fiches employés inchangés.

### Résultat

Captures et mesures : `docs/captures/employes-kpi-compacts/` (1440 clair/sombre,
huit largeurs au total). Montage sur JSX et CSS réels, données fictives et
sidebar simulée, pas une session authentifiée. À 1280 px, carte Effectif
491 × 233 → 241 × 185 px ; ensemble 440 → 185 px de haut. À 1180 px, largeur
441 → 294 px, ensemble 440 → 324 px de haut. Aucun débordement détecté.
127 tests ciblés verts, build réussi. Audit charte strict global NON CONFORME
sur la dette existante : ne pas annoncer une conformité globale.

## 15. Nom complet sur le badge — 15/10/2026

Signalement : bas du prénom et du nom coupé sur la carte de service.
Cause reproduite dans Chromium : le titre flex avec `overflow: hidden` était
comprimé de 23 à environ 17,66 px. Les noms longs étaient aussi en nowrap/ellipsis.

Correction dans BadgeEmploye uniquement : nom non compressible, retour à la ligne
sans ellipse, espaces resserrés pour les noms longs, QR SVG en bloc pour retirer
son espace de ligne de base. Dimensions du badge, du portrait et du QR inchangées ;
pas de changement des données, palette, motifs, photographie ou actions.

### Résultat

`docs/captures/badge-nom-complet/` : captures avant/après, 1440 clair/sombre,
cas long à 360 px, mesures de quinze configurations (cinq noms × trois largeurs).
Aucun texte de nom rogné ni chevauchement dans ces cas. Exports réels via
html2canvas relus : nom signalé et nom long complets, QR visible, 900 × 1560 px.
Données de démonstration et initiales, sans reproduction de la photo employé.
32 tests ciblés verts, build réussi. Audit charte global toujours NON CONFORME.

## 16. Carte géographique en fond de chargement — 15/10/2026

Maquette carte en pointillés choisie, puis autorisation de coder reçue. Le fond
couvre la scène de chargement de la page Employés ; panneau compact au premier
plan, double feutre, illustration validée conservée. Animation simultanée et lente
des territoires cuivrés et de leurs repères, indépendante de la progression.

Le catalogue actif a été vérifié en lecture seule : 22 pays dans
`public.countries_payroll_config`. Instantané décoratif documenté, sans confondre
présence commerciale et couverture juridique. Géographie Natural Earth générée
hors ligne ; aucune API de carte ni donnée de localisation client.

Option explicite `carteGeographique` sur l'annuaire uniquement : Planning,
Pauses, Absences et fiche individuelle ne changent pas de fond par héritage.
Données prêtes, étapes, pourcentage, temps plancher et bouton Passer inchangés.
Le décor est aria-hidden, non interactif, et immobile en reduced-motion.

### Résultat

`docs/captures/chargement-carte-pays/` : captures 1440 clair/sombre et cinq autres
formats jusqu'à 320 px ; mesures, limites et périmètre de test dans le README.
Montage avec composants et images réels, données fictives, pas une session
connectée de production. Aucun débordement horizontal ni erreur JS détecté.
83 tests ciblés verts, build réussi. Nouveaux fichiers ESLint sans erreur ;
4 erreurs déjà présentes dans le composant partagé, confirmées sur la base.
Audit charte global toujours NON CONFORME : pas de conformité globale annoncée.

## 17. Rectification du périmètre et du fond animé — 15/10/2026

Le responsable confirme quatre pays réellement couverts : France, Bénin,
Congo-Brazzaville (CG, affiché « Congo ») et Sénégal. **Pas RD Congo (CD), ni
Côte d'Ivoire.** Cette confirmation remplace pour le décor l'inférence erronée
faite depuis les 22 configurations pays en base. Liste et géométrie filtrées,
générateur et tests adaptés. Aucune configuration métier modifiée.

Fond panoramique agrandi et recadré pour occuper aussi la gauche. L'animation
porte désormais sur les continents neutres eux-mêmes, et pas uniquement sur
les pays cuivrés situés à droite. Leurs teintes restent distinctes : pas de
nouvelle couverture implicite. Légende des quatre noms sur petit écran quand
le panneau masque les repères. Réduction des mouvements respectée pour ce fond.

### Résultat

`docs/captures/chargement-carte-quatre-pays/` : six formats, clair/sombre 1440 px,
mesures du changement réel d'opacité des continents, codes FR/BJ/CG/SN exacts,
pas de débordement horizontal ni erreur JS détecté, Passer toujours opérationnel.
Montage avec les vrais composants et des données de démonstration, pas une
session authentifiée. 84 tests verts, build réussi et ESLint ciblé sans erreur.
Audit charte global NON CONFORME sur sa dette existante.

## Alignement du chargement de la fiche collaborateur — 15/10/2026

**Demande :** remplacer le chargement avant `/employes/:id` par celui de la
page Employés, car les étapes sont illisibles en sombre. **Ne pas toucher au
double feutre.**

**Périmètre avant code :** activer sur `Employee360` la même variante
`carteGeographique` de `EmployesLoadingScreen` que sur l’annuaire. Elle réutilise
la scène, le fond, le cadrage et la règle sombre existants, sans dupliquer
l’écran. Conserver les textes propres à la fiche, les 13 requêtes suivies,
la progression réelle, le bouton Passer et la durée plancher existante.
Aucune modification de CSS, de jetons, de double feutre ou de logique métier.

**Diagnostic :** sans cette variante, `.emp-loading-step.is-active` associe
le fond clair `--charte-blanc` à l’encre ivoire du sombre. La variante de
l’annuaire possède déjà la bonne paire texte sombre / fond clair.

**Recette attendue :** même variante que l’annuaire, contraste du libellé
actif et du bouton Passer en sombre et clair, progression et états prêt/en
cours conservés, absence de débordement à 1440/390/320 px. Recette isolée,
pas une validation de session authentifiée.

### Résultat de cet alignement

- Une seule propriété ajoutée au code de production : `carteGeographique`
  dans `Employee360.jsx`. **Aucun CSS, jeton ou double feutre modifié**.
- **122 tests ciblés / 6 fichiers verts**, dont 7 nouveaux contrôles de
  branchement AST et de rendu ; les 13 requêtes, le plancher et les callbacks
  de progression restent inchangés. Tests existants de rendu de la fiche verts.
- Build Vite/PWA réussi ; ESLint du nouveau test et `git diff --check` propres.
- Captures réelles du composant et CSS globaux/fiche, avec états simulés :
  `docs/captures/fiche-chargement-employes/` (clair/sombre 1440,
  sombre 390/320, `recette.json`). Quatre étapes vérifiées dans chaque vue,
  bouton Passer actionné au clavier, puis état prêt à 100 %. Passer ne marque
  pas les données comme prêtes. Aucune erreur JS ni débordement horizontal.
- Mesures navigateur du texte d’étape active et du bouton Passer consignées
  dans `recette.json`. Il s’agit des libellés, pas d’une certification de tous
  les pictogrammes et de toute l’application.
- Recette isolée : pas de session authentifiée, de requête Supabase ou de
  contrôle RLS réel. Les données de la fiche et les autres écrans sont inchangés.
- Audit charte global strict toujours **NON CONFORME** sur la dette héritée
  (2 conformes, 3 écarts, 7 à l’œil, 3 non applicables). Ce correctif ne modifie
  aucune feuille de style et n’ajoute aucune couleur.
- Non déployé à ce stade.
