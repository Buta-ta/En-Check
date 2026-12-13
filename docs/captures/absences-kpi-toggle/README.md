# Absences — toggle des sept KPI à côté d’Export

- Un interrupteur natif (`button role=switch`) juste avant Export, avec libellé
  « KPI affichés / KPI masqués », état `aria-checked` et lien `aria-controls`.
- La poutre complète reçoit `hidden` et `display:none` : ni cartes, ni cordes,
  ni marge réservée. Les alertes, filtres et calendrier restent dans le flux.
- Préférence locale `encheck.absences.kpi-visible` : restaurée dès l'initialisation,
  affichée par défaut, écrite après chaque changement. Cette préférence concerne
  ce navigateur, sans ajout de données métier ni modification du profil serveur.
- Si le stockage est inaccessible, le toggle fonctionne encore en mémoire.
- Le toggle n'est présent que dans l'onglet Absences ; revenir des autres onglets
  conserve le choix. Les actions Export et Déclarer gardent leurs gestionnaires.
- Aucune modification du calcul des KPI ou du chargement des données.

## Vérification

90 tests réussis (5 fichiers), dont 8 nouveaux tests : défaut, sept cartes,
position avant Export, masquage/réaffichage, restauration des deux états,
stockage invalide ou bloqué, actions conservées et câblage de la page.
ESLint du hook, de la chemise et du nouveau test propre ; build Vite/PWA réussi.
`git diff --check` sans erreur.

Chromium : 1440×900 clair/sombre, 390×844 et 320×568. Les mesures confirment que
le calendrier remonte de toute la hauteur de la poutre, sans espace conservé
(environ 159 px en desktop et 981 px à 390 px dans le montage de démonstration).
Préférence après rechargement dans les deux états, Entrée/Espace, changement
et retour d'onglet, actions Export/Déclarer vérifiés. Pas de débordement horizontal
ni d'erreur JavaScript détectés. Captures affichées/masquées en desktop ; captures
masquées sur mobile. Mesures dans `mesures.json`.

Montage isolé de la vraie chemise, du vrai hook de préférence, des vrais KPI et
calendrier avec les styles de l'application. Données fictives, sans session
connectée ni vérification de sauvegarde métier. Le câblage de la page est aussi
couvert par une assertion source. Ce n'est pas une preuve de déploiement.

Audit charte strict global : NON CONFORME. Les contrôles et résultats sont
identiques à la base `d7e011e` (2 PASS, 3 FAIL), aucun nouvel écart automatique.
Le compteur descriptif des marges passe de 1838 à 1839 déclarations ; les
42 valeurs distinctes restent inchangées. Pas de conformité globale annoncée.
