# Pauses — tablette, cadre bogolan et Planning

## Changements

L’ancien pied du grand sceau est remplacé par `EnCheckBrandMark`, le composant
partagé de la tablette de pointage. Le sceau, le titre, la devise et les commandes
existantes sont conservés. Aucun nouveau logo n’est dessiné.

Le drapeau autonome au-dessus de la page est retiré. Un cadre unique entoure
l’en-tête complet, avec les mêmes fichiers que les cadres bogolan des pages
Équipes/Tâches : `paie-bogolan-haut.webp` et `bogolan-vertical.webp`. Répétition
horizontale/verticale sans étirement ; le texte reste sur sa feuille intérieure.
Épaisseur 18 px, 12 px sous 650 px ; la marque et le titre se réorganisent sous
480 px pour ne pas déborder avec le nouveau cadre.

## Cause de Planning masqué

La fabrique partagée `sectionsNavAdmin` était bien utilisée, mais son callback
`moduleActif` cherchait toujours l’entreprise dans `entreprises`. Or Pauses ne
chargeait cette liste **que pour les super admins**. Pour les autres rôles,
la liste vide était interprétée comme tous les modules désactivés.

La page charge maintenant la seule entreprise concernée pour un non-super
(`id` filtré, lecture sous les mêmes autorisations serveur). Une résolution
commune fournit les modules et l’identité à la sidebar. Le cache de la même
entreprise sert de repli pendant la lecture ; la ligne fraîche prime toujours,
y compris un module explicitement désactivé. Aucune autre entreprise n’est
utilisée par défaut. La règle super_admin est conservée.

Planning n’est pas forcé visible : il reste masqué si `module_planning` est
absent ou faux. Aucun changement de route, de droits ou de règle serveur.
Le rail et la sidebar gardent leur fabrique et leur composant communs.

## Validation

44 tests ciblés verts (6 fichiers), dont 9 nouveaux : modules actifs/inactifs,
cache, priorité de la ligne fraîche, absence d’entreprise incorrecte, super admin,
câblage de la page, logo et cadre. Tests existants des commandes et du service
de pauses conservés. Build Vite/PWA réussi. ESLint helper/nouveaux tests et tests
modifiés propre, `git diff --check` sans erreur.

Chromium : 1440×900 clair/sombre, 1024×768, 390×844 et 320×568. Logo tablette et
quatre bandes présents, aucun drapeau ni débordement horizontal détecté. CSV,
ajout et menu Jour/Semaine/Mois fonctionnels. Planning visible dans le registre
ouvert depuis la rubrique Équipe du rail avec module activé, absent avec module
désactivé. Six captures dont le registre ouvert ; résultats dans `mesures.json`.

Montage isolé des vrais composants en-tête, coque, sidebar et rail avec données
fictives. Les lectures de libellés sont simulées localement. Pas de session
connectée, pas de validation des données de production ni d’appel métier réel.
La lecture d’entreprise ajoutée à la page est couverte par assertion de câblage ;
les cas de résolution et de visibilité sont testés directement.

Audit charte strict global NON CONFORME : sortie JSON identique à la base
`0b75e0b` hors horodatage, mesures comprises (2 PASS, 3 FAIL). Aucun nouvel écart
automatique ; pas de conformité globale annoncée.
