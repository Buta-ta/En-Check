# Navigation partagée — rail et registre

## 1. Contrat — 15/10/2026

Toutes les routes administrateur utilisant `SidebarUnique`. Thème clair existant conservé ; thème sombre « Double feutre terre » avec la hiérarchie « Registre calme ».
Autorisation : « je valide ton choix. code et ce qui m'intéresse c'est le résultat ».
Références : capture utilisateur image-116.png, CHARTE §4/§6.2, D-026. Les planches historiques 24/26 ne sont pas présentes dans ce checkout ; la capture utilisateur et le composant existant servent de référence de composition.

## 2. Structure validée avant code

Rail permanent, entreprise, rubriques, compte ; registre repliable avec marque, filtre et feuilles en escalier. Aucune modification des dimensions grand écran, des routes, des données, des droits ou du mécanisme d’ouverture. En sombre sur mobile, les deux enveloppes à largeur fixe sont bornées à la largeur du panneau : le pied ne se retrouve plus tronqué.

## 3. Formes et jetons

Boutons contour, champ cadre, cartouches de navigation existants. Double trait dur sans flou conservé sur rail/registre. Contours sable patiné, ombres terre ; feuilles intérieures plus discrètes. Textes ivoire. Sélection : cartouche sur surface secondaire et bordure argile claire ; focus clavier ivoire séparé.
Uniquement des jetons de `tokens.css` et des mélanges de ces jetons. Aucune nouvelle couleur brute dans les composants. Ne pas réaffecter `--charte-encre` : les textes et la marque restent lisibles.

## 4. Recette attendue

- Navigation reconnaissable, doubles feutres présents mais non ivoire en sombre.
- Sélection distincte au repos et au survol, `aria-current` inchangé.
- Focus clavier visible, champ de filtre lisible, entreprise et menu cohérents.
- Clair inchangé ; mobile sans débordement de page, panneau et actions utilisables.
- Captures réelles du composant à 1440 px en clair/sombre et à 390/320 px ; recette isolée sans connexion à la base, pas de fausse validation authentifiée.

## 5. Résultat

- **92 tests / 7 fichiers verts**, dont 6 nouveaux tests de portée CSS, jetons, contraste, sélection, focus et mobile ; navigation, sélecteur entreprise, libellés personnalisés et marque couverts par leurs suites existantes.
- **Build Vite/PWA réussi**. ESLint du nouveau test et `git diff --check` sans erreur.
- Chromium, vrai composant React et vrais CSS : sombre 1440/390/320, clair 1440 ; aucune erreur JS, aucun débordement de page. Filtre « pauses », repli/réouverture et ouverture du menu entreprise vérifiés à ces trois largeurs sombres. Focus après Tab : contour ivoire solide 2 px.
- Mesures navigateur des paires échantillonnées : texte principal 13,84:1 ; actif 11,88:1 ; titres secondaires 8,30:1 ; contour structurel 4,31:1 ; contour de sélection 6,41:1. Ces valeurs concernent les éléments listés dans `recette.json`, pas une certification de toute l’application.
- **Clair 1440 identique pixel à pixel** avec le CSS de base appliqué au même composant. Aucun nouveau sélecteur ne vise le clair.
- Captures : `docs/captures/navigation-terre/` — clair/sombre 1440, détails rail + registre, mobile 390/320, focus et menu entreprise ; mesures `recette.json`.
- Audit charte global toujours **NON CONFORME** : C1 3882 couleurs héritées, C9 105 ombres floues héritées, C10 314 rayons hors liste hérités. Aucun ajout de couleur brute, de flou ou de rayon dans ce correctif. Pas de note globale artificielle attribuée ; les planches historiques sont absentes.
- Recette isolée avec données de démonstration, aucun accès distant autorisé par le navigateur de recette. Pas de connexion authentifiée ni de validation des droits/RLS ; aucun code métier ou JSX modifié.
- D-026 consigne l’autorisation de faire évoluer ce traitement sombre. Code et captures disponibles sur la branche de travail ; **non déployé** à ce stade.
