# Fiche de page — Rapports

## 1. Identité et référence

- Route : `/rapports` ; titre : « Rapports ».
- Référence : maquette validée par le fondateur, `maquettes/rapports-bandeau-elargi.png`
  (maquette locale, hors dépôt). Elle remplace la disposition antérieure décrite
  dans `docs/RAPPORTS-BOGOLAN-REGISTRES.md` pour les points modifiés ici.
- Palette, police, rayons et ombre : jetons de `src/styles/tokens.css` ; thèmes
  clair et sombre hérités de la racine.
- Motif : bogolan autour de la plaque d'en-tête ; le bandeau horizontal séparé
  en haut est supprimé. La bande de pied existante n'est pas concernée.

## 2. Structure validée

1. Plaque de titre compacte, entourée de bogolan et élargie à la largeur du
   contenu, retour à gauche et signature à droite.
2. Ligne discrète de contexte : entreprise, période et jours ouvrés.
3. Deux colonnes : composeur à gauche ; contenu du rapport au-dessus de l'aperçu
   à droite. En petit écran, les colonnes se suivent dans cet ordre.
4. Composeur : dates, entreprise selon les droits, sujet, rubriques, note de
   planning et trois exports. La recherche d'employé, les sous-options des jours
   fériés, les modules indisponibles et leurs états restent utilisables.
5. Panneau de contenu dynamique, puis aperçu actualisable avec état vide et
   données existants. Pas de chiffres fictifs.

## 3. Formes et interdits

- Bouton plein pour le PDF, boutons contour pour PDF graphique et tableur.
- Champs cadrés, rubriques activables avec état exprimé par une coche et
  `aria-pressed`, cartes à contour et ombre dure.
- Pas de nouvelle couleur hors jetons, pas d'ombre floue, pas de navigation
  rapide ni de bascule de thème locale. Aucun calcul ou export métier changé.
- Ordre de lecture, focus clavier, droits d'accès et états conditionnels conservés.

## 4. Mesures et adaptation

- Titre 20 px, corps 14 px, micro 11 px ; espacements et rayons via les jetons.
- Champs tactiles : 44 px minimum sur mobile et 16 px pour éviter le zoom iOS.
- Même largeur maximale pour le cadre et les cartes ; deux colonnes sur grand
  écran, une colonne sous 980 px ; pas de défilement horizontal imposé.

## 5. États et critères de recette

- Chargement, erreur, aucune donnée, aperçu peuplé et modules désactivés :
  conserver les comportements existants et ne pas inventer de valeurs.
- Vérifier la disparition du bandeau supérieur, la présence du pied et du
  cadre, la disposition des trois panneaux, les trois exports, les sélections,
  la recherche, les options conditionnelles et l'adaptation mobile.
- Le contrôle visuel clair/sombre à 1440 px et aux petites largeurs reste à
  effectuer ; aucune note visuelle n'est prétendue avant capture et revue.

## 6. Résultat et portes avant fusion

- Suite complète : 3 149 tests sur 220 fichiers. Build réussi ; lint global :
  0 erreur, 7 avertissements préexistants ; fichiers modifiés : 0 avertissement.
- Charte globale : NON CONFORME (dette C1 : 4 324 couleurs, C9 : 118 ombres,
  C10 : 307 rayons). C2 et C6 passent ; aucune couleur ou ombre floue ajoutée
  dans la feuille Rapports.
- Captures réelles clair et sombre : non réalisées. Chromium disponible par
  paquet ne démarre pas ici faute de bibliothèques système NSS ; à soumettre
  avant fusion, avec contrôle mobile et coins du tissu.
- Notation V1–V5 : en attente de revue humaine.
- Dérogation : la suppression du bandeau supérieur est une instruction explicite
  du fondateur pour cette page ; le cadre reste celui déjà validé au bogolan.

## 7. Reprise : sidebar, rail et profils des entreprises

- Instruction du fondateur : ramener la sidebar et son rail sur la page, avec
  les images de profil des entreprises. Modèle partagé : `CoqueAdmin`,
  `SidebarUnique`, `SelecteurEntreprise` et `sectionsNavAdmin`.
- Le super-admin conserve la vue consolidée et le choix des entreprises ; un
  administrateur ordinaire ne voit que l'entreprise de son périmètre.
- Le formulaire et le rail pilotent la même sélection. Logo public ou signé,
  repli sur initiale ; pas de nouveau thème ou bouton de navigation local.
- Vérification visuelle en clair et sombre, sur grand et petit écran : en
  attente. Suite Vitest : 222 fichiers / 3 190 tests réussis ; build réussi ;
  lint gate : 0 erreur, 7 avertissements préexistants. Charte : dette globale
  C1/C9/C10 inchangée. Voir `docs/RAPPORTS-SIDEBAR.md`.
