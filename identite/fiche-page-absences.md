# Fiche Absences — chargement « Le calendrier des relais »

## Demande validée

Route `/absences`. Remplacer l'ancienne illustration de chemise par la scène
choisie option 2 : une responsable et deux collaborateurs devant un calendrier
mural, demande de congé et transmission du travail. Papier ivoire, cuivre,
vert sauge ; pas de signe de maladie ni d'approbation automatique.
Référence locale : `maquettes/absences-calendrier-des-relais.png`.
Contexte de page existant : `docs/ABSENCES-CHEMISE.md`, `docs/ABSENCES-TRANSAT.md`.

## Périmètre

Réutiliser la carte de chargement commune. Illustration intégrale, mouvement
discret de la fiche puis teinte de deux cases. Même fond cartographique que sur
Employés/Planning : France, Bénin, Congo-Brazzaville (Congo) et Sénégal.
En mode de mouvement réduit : image et carte fixes, sans animation additionnelle.

Ne pas modifier données, droits, calculs, demandes, états d'approbation,
étapes, libellés d'accès, logique dataReady ou temporisation de la page.
Pas de sortie déclenchée par la fin de l'introduction ; Passer garde son rôle.
Les autres illustrations, notamment les cadrages du Planning, restent intactes.

## Résultat — 15/10/2026

Image choisie convertie en WebP (1672 × 941 px, environ 243 Kio), sans nouvelle
génération ni redessin. Copie masquée sur la fiche pour un mouvement très léger,
deux cases décoratives, sans texte ou statut inventé. Deux options de présentation
facultatives dans le composant commun ; classe locale annulant ses zooms Planning.

Captures et mesures : `docs/captures/absences-calendrier-relais/` : six formats,
clair/sombre 1440 px, mobile et paysage bas. Image entière, fiche/cases animées,
quatre pays exacts, pas de débordement horizontal ni erreur JS détecté ; accès,
état prêt, titre long, image indisponible, skip et reduced-motion vérifiés.
Montage sur vrais composants et images, données fictives, pas une session connectée.
92 tests ciblés verts, build réussi, ESLint ciblé propre. Audit charte strict global
NON CONFORME sur la dette existante ; pas de conformité globale annoncée.

## Ajustement demandé — animation comme Employés

La demande « animes cette image […] comme […] employés » remplace le seul
micro-mouvement de fiche par trois silhouettes animées indépendamment, en
conservant l'image choisie et le décor fixe. Découpe locale, pas de nouvelle
illustration : collaborateur et fiche ensemble, collègue à gauche, responsable
et dossier ensemble. Boucle décalée de 3,6 s ; pas de zoom ni d'action métier.
Comme Employés, les calques ne remplacent l'image fixe que lorsqu'ils sont tous
chargés. Échec d'un calque ou préférence de mouvement réduit : image fixe entière.

### Résultat de l'ajustement

Quatre WebP supplémentaires (environ 360 Kio), script de découpe reproductible,
aucun changement du composant partagé. Bascule après décodage des quatre calques ;
repli sur l'image fixe si un fichier échoue. Trois animations de personnages
séparées, fiche/main solidaires, calendrier fixe. Pas de changement métier.

Preuves : `docs/captures/absences-relais-animation/`, dont aperçu GIF de la vraie
scène et sept captures clair/sombre/mobile/paysage. Chromium : trois transforms
évoluent, décor fixe, aucun débordement horizontal ni erreur JS, reduced-motion,
Passer, 100 % sur dataReady, échec de chacun des quatre calques vérifiés.
Montage isolé, entreprise fictive, pas de session authentifiée.
95 tests ciblés verts, build Vite/PWA réussi, ESLint décor/tests propre.
Audit charte strict NON CONFORME, JSON identique à la base `9ea8b14` hors date.

## Calendrier interactif — demande validée le 15/10/2026

Clic sur une case de jour d'une ligne employé : ouvrir le formulaire existant
« Déclarer une absence », collaborateur et dates début/fin préremplis depuis
la case. Aucun enregistrement au clic. Les barres d'absence conservent leur
tiroir de détail, le glisser-déposer de motif reste intact. Même geste en vue
jour, semaine et mois, y compris week-end/jour férié ; les contrôles métier
existants du formulaire restent responsables de la validation.
Survol d'un en-tête L/M/M/J/V/S/D : infobulle native avec jour complet et date
(par exemple « Lundi 7 déc. 2026 »). Pas de nouveau modal ni de refonte visuelle.
Boutons de case transparents, contour de focus aux jetons de la charte ;
activation native au clavier (Entrée/Espace). Absence de callback : pas de
fausse action de création. Conservation des filtres, du pli et des droits existants.

### Résultat — cases et en-têtes

Boutons natifs transparents sous les barres, callback `onDeclarer` relié au
`handleAdd` de la page. Employé et dates ISO préremplis ; aucune sauvegarde au
clic. Barres de détail et dépôt de motif conservés. En-têtes `time` avec nom
complet en `title` et libellé accessible ; pas de nouvelle couche visuelle.
129 tests verts (7 fichiers), build réussi, ESLint calendrier/nouveau test propre.
Chromium : souris et Entrée/Espace, dates/employé dans le vrai formulaire,
Échap, détail, dépliage, trois modes ; clair/sombre 1440 px et mobile 390 px.
Preuves et limites : `docs/captures/absences-cases-declaration/`.
Audit charte strict NON CONFORME ; JSON identique à la base `fb6442b` hors date.

## Toggle des KPI — demande validée le 15/10/2026

Un seul interrupteur près d’Export dans la chemise, pour afficher/masquer les
sept KPI ensemble. Le dernier choix est conservé dans le stockage local du
navigateur, avec affichage par défaut. Masquer retire toute la poutre et son
espace ; les alertes, filtres et calendrier restent accessibles et remontent.
Pas de modification des chiffres, des droits ou des autres sections. Clavier,
clair/sombre, mobile et stockage indisponible à vérifier.

### Résultat — toggle des KPI

Interrupteur juste avant Export, libellé affichés/masqués, `aria-checked` et
`aria-controls`. Poutre entière masquée via hidden/display:none, sans espace
conservé. Préférence locale restaurée à l'initialisation et sauvegardée ; repli
en mémoire si stockage bloqué. Pas de changement de chiffres ni de backend.
90 tests verts, build réussi, ESLint hook/chemise/nouveau test propre.
Chromium : 1440 clair/sombre, 390 et 320 ; remontée réelle du calendrier,
rechargement des deux états, Entrée/Espace, onglets et actions conservées.
Captures et limites : `docs/captures/absences-kpi-toggle/`.
Charte stricte NON CONFORME ; mêmes résultats qu'à la base `d7e011e`, aucune
nouvelle valeur d'espacement distincte ni nouvel écart automatique.
