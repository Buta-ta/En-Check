# Absences — cliquer une case pour déclarer

## Comportement

Une case de jour sur une ligne employé est un bouton natif transparent, placé
sous les barres d'absence. Au clic, Entrée ou Espace, elle transmet au callback
existant `onDeclarer` : `employee_id`, `start_date`, `end_date` (même jour).
La page branche ce callback sur son `handleAdd`, qui réinitialise le formulaire
existant en mode création. Aucun enregistrement n'a lieu à l'ouverture.

Le bouton « Déclarer une absence » reste inchangé dans son rôle : ouverture
sans préremplissage de case. Il ne transmet pas l'événement du clic comme données.
Un clic sur une barre ouvre toujours le tiroir de détail. Le glisser-déposer
reste piloté par `onDeposerMotif`. Aucune modification des règles de validation,
des droits, du pli, des filtres, des calculs, des sauvegardes ou du backend.

Les en-têtes deviennent des éléments `time`, avec date ISO, libellé accessible
et infobulle native `title`. Le survol explique par exemple « Lundi 7 déc. 2026 »,
« Mardi 8 déc. 2026 », « Mercredi 9 déc. 2026 ». Les initiales restent affichées.
L'infobulle est celle du navigateur, pas une nouvelle surcouche graphique.

## Vérifications

- 129 tests réussis, 7 fichiers : calculs de calendrier, modes, pli, tringle,
  rendu, charte Absences et 11 nouveaux tests de cases/en-têtes.
- Nouveaux tests : dates et employé, dépliage, jour/semaine/mois, semaine à cheval
  sur deux années, bouton général sans événement transmis, détail de barre,
  dépôt de motif, absence de cibles sans callback, sept jours complets, câblage
  de la page sur son formulaire existant.
- Build Vite/PWA réussi ; ESLint composant/calendrier et nouveau test propre ;
  `git diff --check` sans erreur.
- Audit charte strict global NON CONFORME. JSON identique à la base `fb6442b`
  hors horodatage : 2 PASS, 3 FAIL ; aucun nouvel écart automatique.

Chromium : 1440×900 clair/sombre et 390×844 clair. Clic réel sur une case,
contrôle des deux champs de date et du collaborateur sélectionné dans le vrai
`AbsenceFormulaire`, fermeture Échap, activation Entrée/Espace, clic sur une
barre (tiroir seulement), dépliage d'un second employé, modes jour et mois.
Les dates comparées sont les valeurs ISO des champs, sans conversion de fuseau.
Sept titres d'en-tête vérifiés, aucune erreur JS. Résultats dans `mesures.json`.

Sur mobile, la colonne d'identité reste collante comme avant : les clics sont
faits sur la portion visible du jour/de la barre, après défilement si nécessaire.

## Limites des captures

Montage isolé des vrais composants calendrier + formulaire et des styles de
l'application ; entreprise/employés fictifs. Le harnais relie le callback au
formulaire, le câblage réel de la page est également vérifié par test source.
Ce n'est pas une session authentifiée ni un test de sauvegarde réseau métier.
Les infobulles natives ne sont pas peintes dans les captures Chromium ; leurs
textes sont contrôlés dans les attributs `title`.
