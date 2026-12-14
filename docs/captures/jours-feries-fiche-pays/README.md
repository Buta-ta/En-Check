# Jours fériés — maquette 2 et fiche pays

## Ce qui est livré

Refonte de la page entière suivant la proposition choisie : bande Lésotho,
contexte entreprise/pays, année, un bouton principal Ajouter un jour, filtres
Tous/Pays/Entreprise, recherche insensible aux accents, registre regroupé par
mois (pagination 25 lignes), calendrier mensuel cliquable, prochain jour,
synthèse et sources. Double feutre, jetons de palette et thèmes partagés.
La sidebar et le rail restent les composants partagés, pas un dessin parallèle.
Sur téléphone, le registre et l’aperçu passent dans une seule colonne.

## Périmètre des données

`HolidayService.getRegisterForEnterprise(id)` lit d’abord le pays de cette
entreprise puis ses jours propres, les fêtes globales de ce seul pays et ses
overrides. Les codes pays sont normalisés. Pas de filtre annuel SQL qui ferait
perdre les récurrences. Un filtre défensif écarte aussi les réponses trop larges.

- Un ancien override actif ne rend plus applicable une fête globale étrangère.
- Les fêtes globales sans pays ne sont plus présumées universelles.
- Sans pays, seuls les jours propres sont conservés, avec un message explicite.
- Les jours propres sont bornés par `enterprise_id`, même si leur code pays est
  ancien ou vide. Aucune ligne n’est effacée pour appliquer ce nouveau périmètre.
- Le superadmin choisit une entreprise ; il n’y a plus de catalogue « tous pays »
  dans cette page. Le choix est repris depuis le contexte/stockage existant.
- Les lectures obsolètes après changement d’entreprise sont ignorées. Rechoisir
  la même entreprise ne vide pas le registre.

La même lecture alimente `getHolidaysForEnterprise` et donc ses consommateurs
(congés, heures et planning). Les overrides du pays restent effectifs. À date
identique, un jour propre gagne sur le global dans les calculs, le prochain jour
et la synthèse. Le registre garde les deux origines explicites pour la gestion.
Aucun changement de RLS, de route ou de données de production.

## Connexion réelle à la fiche pays

Le calendrier Bénin auparavant dans `modelesFeries.js` est déplacé sans changer
ses règles dans `src/data/pays/calendriers/bj.js` et rattaché à
`FICHE_BJ.joursFeries`. Les API historiques `modeleFeries`, `feriesDuModele`, etc.
lisent maintenant ce rattachement ; aucun second catalogue n’est entretenu.

Le dialogue affiche la fiche correspondante et ses sources. Le superadmin peut
compléter le calendrier enregistré depuis ce modèle, après aperçu et relecture
des dates existantes ; seules les dates du pays sélectionné sont proposées.
Les dates lunaires ne sont jamais générées. Il n’y a ni chargement automatique
silencieux ni nouvelle certification juridique des références héritées.

Limites du contenu actuel : une fiche Congo existe sans calendrier documenté ;
il n’y a pas de fiche France/Sénégal dans ce registre de code. L’interface le dit
et continue de montrer les dates enregistrées du bon pays, sans fabriquer de
règles ni de dates manquantes. Aucune couverture pays n’est déduite d’une liste
technique historique ou du catalogue de configuration fiscale.

## Écritures et contrôles

Création toujours propre à l’entreprise, même pour le superadmin. Modification
et suppression bornées à l’ID et à l’entreprise, confirmation avant suppression.
Toggle Pays = application du jour ; toggle Entreprise = jour travaillé. Le sens
est annoncé par le libellé accessible et rappelé sous le registre. Une majoration
personnalisée de zéro reste zéro (elle était auparavant remplacée par 100).
Les dialogues piègent le focus et se ferment par Échap hors enregistrement.
Les pannes de lecture et d’écriture sont visibles et les commandes concernées
sont désactivées pendant les opérations.

## Preuves

- **219 tests / 13 fichiers verts** : registre strict, pays étrangers/sans pays,
  anciens overrides, isolation entreprise, erreurs de lecture, récurrences,
  dates invalides/29 février, raccordement fiche, calculs du modèle existant,
  année, filtres, calendrier, pagination, écritures, choix mémorisé, courses de
  lecture, panne/reprise et consommateurs employés/congés/règles pays.
- ESLint page/dialogue/services/calendrier/tests touchés propre (la grosse fiche
  juridique Bénin ne reçoit qu’un import et le rattachement, inchangée sinon).
- Build Vite/PWA réussi ; `git diff --check` propre.
- Chromium : 1440 clair/sombre, 1024, 390 et 320. Aucun débordement horizontal
  global ni erreur JS. Recherche, filtres, année, fiche et Échap vérifiés partout.
  Sur ordinateur : toggle aller/retour, création, modification et suppression
  confirmée, ouverture de la rubrique depuis le rail. État de panne également
  contrôlé. Mesures : `mesures.json`.

Captures : cinq tailles/thèmes, dialogue fiche pays et navigation ouverte. Les
captures pleine page des mobiles montrent le rail fixé au bas de la fenêtre
initiale ; c’est un composant fixe, pas une barre au milieu du contenu déroulant.

**Limite de recette :** le navigateur utilise la vraie page, le vrai service,
les vrais contextes et la vraie sidebar avec le CSS global ; seule la base est
simulée localement. Données fictives, horloge de démonstration 15 octobre 2026.
Les modifications navigateur ne touchent aucune base. Pas de validation de
session authentifiée/RLS, de déploiement ou du contenu légal en production.

## Audit charte

`npm run charte -- --strict` reste **NON CONFORME** globalement : mêmes statuts
que la base `ccd277f` (2 PASS, 3 FAIL, 7 manuels, 3 non applicables). Les mesures
diminuent avec la suppression de l’ancien CSS : 69 → 67 tailles distinctes,
2416 → 2308 déclarations de taille ; 1839 → 1753 marges ; 1032 → 1000 rayons.
Pas de nouvelle valeur distincte de marge/rayon. Comparatif machine joint dans
`audit-comparaison.json`. Il ne s’agit pas d’une conformité globale annoncée.
