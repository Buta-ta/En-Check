# Réglage des voyants et messager des heures — 15/10/2026

Implémentation locale de la maquette 2 retenue, pas une nouvelle image générée.
Les PNG proviennent de Chromium/Playwright exécutant les **vrais composants**
`PreferenceVoyantsModal`, `MessagerPersonnage` et `EnTeteBento` avec leurs styles,
polices et illustrations de production. L'enveloppe et le logo sont ceux du
composant réel, pas ceux de la maquette générée.

## Périmètre et limites

Recette isolée, aucune session administrateur ni connexion à une vraie base.
Deux notifications et l'entreprise de démonstration sont fictives. Les tests
n'attestent donc ni des permissions ni des données d'une entreprise réelle.
Le défaut géométrique du bandeau des heures a été reproduit avant correction :
aucun emplacement avec le padding de 16 px et la colle protégée en bas.
Aucun déploiement effectué pour ce chantier.

## Captures

- `modal-{light,dark}-{1440,390}.png` : aperçu réel, trois toggles, vignette
  sélectionnée, deux emplacements désactivés, légende repliée, fermeture.
- `modal-salut-1440.png` : image prise pendant le salut, mouvement autorisé.
- `heures-{light,dark}-{1440,1024,390}.png` : en-tête et vrai messager ; la
  place disponible détermine personnage seul ou mini-fiche, jamais un cadre
  redimensionné. Une marge de 240 px simule le rail pour les largeurs bureau.

Les captures statiques utilisent la réduction de mouvement pour stabiliser les
mesures ; le salut est testé séparément en mouvement normal (1 800 ms).

## Vérifications navigateur

`recette.json` : 4 configurations du modal et 6 du bandeau des heures.
Vérifie le chargement de l'aperçu, la persistance du mode, la légende native,
les futurs choix désactivés, Échap et le retour au déclencheur, les dimensions
inchangées de l'en-tête et l'absence de collision avec ses commandes et la colle.
Aucune erreur JavaScript relevée dans ces configurations.

`interactions.json` : salut animé, retour au repos, Tab dans le dialogue natif
(pas d'accès aux commandes derrière ; un arrêt sur le chrome du navigateur est
possible), fermeture par bouton et défilement à 390 × 640 avec légende ouverte.

Tests unitaires : `PreferenceVoyantsModal.test.jsx` et
`mesurerEspaceMessager.test.js`. La non-régression du clic fiche, du salut métier
et des cinq destinations reste couverte par les suites existantes.

## Portes finales

- Suite complète : **538 fichiers, 7 200 tests réussis**.
- Build Vite/PWA réussi (avertissement existant sur la taille de certains chunks).
- Porte ESLint : 0 erreur, 9 avertissements existants ; lint ciblé propre.
- `git diff --check` propre.
- Charte stricte globale : C1/C9/C10 restent non conformes, compteurs identiques
  au commit de base (3 897 / 105 / 314), aucune conformité globale annoncée.

## Ajustement demandé ensuite : retrait du lien compteur

Le fondateur ne veut plus voir « 🔔 … notifications à lire » dans l'en-tête des
heures, quel que soit le mode. L'élément lien est désormais retiré du JSX. Les
captures `heures-*` et `recette.json` ont été actualisées après ce retrait.
Les assertions navigateur vérifient également l'absence de `a.eb-notifications`
et de l'emoji cloche, en mode cadre comme en mode personnage. Les modes cadre,
personnage et fixe sont couverts avec 1, 2 et 50 notifications en test unitaire.
Validation supplémentaire : 42 tests ciblés / 7 fichiers, lint ciblé et build
réussis. La suite complète de 7 200 tests ci-dessus précède ce dernier ajustement.
Aucun changement au modal ou aux styles des cadres pour ce retrait.
