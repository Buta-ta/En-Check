# Jours fériés — bloc informatif bogolan (maquette 1)

## Périmètre

Remplacement du bandeau Lésotho autonome par le bloc informatif choisi. Le titre
et le contexte quittent l’ancien rang d’en-tête pour éviter un doublon. Les
commandes d’année et Ajouter un jour restent immédiatement sous le bloc. Aucune
modification des services, du filtrage pays, des droits ou des calculs.

Le composant `JoursFeriesInfo` présente : sceau calendrier, titre et sous-titre,
entreprise, pays de référence, année affichée, date et nom du prochain jour
applicable. Il utilise exactement le prochain jour déjà calculé par le registre
(en tenant compte des désactivations et de la priorité des jours propres).
Aucune date ni entreprise de la maquette n’est codée en dur. Le pied ouvre le
dialogue existant de la fiche pays.

Cadre complet : haut, bas, gauche et droite ; tissus bogolan déjà livrés
`paie-bogolan-haut.webp` / `bogolan-vertical.webp`, répétés sans étirement. Feuille
intérieure sur surface, texte jamais sur le tissu, double feutre et ombre dure.
Épaisseur 24 px, 12 px sous 650 px. Une seule composition à grande largeur,
réorganisation en deux rangs puis grille de deux colonnes mobile. Palette et
polices partagées, aucune couleur ajoutée en dur. La route culturelle partagée
n’est pas changée pour les composants historiques hors de ce bloc.

En attente/sans entreprise/erreur, les informations indisponibles sont nommées,
pas remplacées par une entreprise ou une date fictive. Le lien est désactivé
jusqu’à disponibilité des données. L’absence de prochain jour est explicite.

## Validation

- 81 tests / 5 fichiers verts : page et dialogues, changement d’année, périmètre
  strict du registre, modèle pays et écritures. Deux tests ajoutés pour le
  prochain jour dynamique et les états chargement/erreur ; assertions adaptées
  à la nouvelle disposition, au cadre unique et au titre non dupliqué.
- ESLint page/composant/test propre. `git diff --check` propre.
- Build Vite/PWA réussi.
- Chromium : 1440 clair/sombre, 1024, 390, 320 et 1440 avec nom d’entreprise
  long. Pas d’erreur JS ni de débordement horizontal global. Cadre mesuré sur
  quatre côtés, titre unique, absence de l’ancienne bande ; navigation annuelle,
  ouverture de la fiche pays et du formulaire d’ajout, fermeture Échap testées.
- Captures complètes et crops du bloc, mesures dans `mesures.json`.

Recette navigateur : vrais composants registre/bloc/coque/sidebar et CSS global,
données de démonstration et lectures de libellés simulées. Horloge de recette
15 octobre 2026 UTC. Pas de session authentifiée ni de vérification RLS ou de
contenu de production. Les tests existants couvrent les écritures ; le navigateur
ouvre les dialogues sans écrire en base.

Audit strict global toujours NON CONFORME : mêmes statuts que la base `b701621`
(2 PASS, 3 FAIL, 7 manuels, 3 non applicables). Comparaison jointe dans
`audit-comparaison.json`. Aucune conformité globale annoncée.
