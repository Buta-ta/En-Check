# Fiche — Tableau de bord de l'espace employé

## Identité et références

- Route : `/employee/dashboard`. Maquette choisie : option 1, `maquettes/tableau-bord-espace-employe.png` (locale, hors dépôt). Les chiffres et les libellés non reliés aux données de la maquette sont fictifs.
- Le fondateur a demandé d'entourer le bloc supérieur du motif bogolan ; reprendre la géométrie et les images du cadre de Rémunérations : tissu horizontal et vertical, bande de 24 px, plaque de papier à l'intérieur. Le texte reste sur la plaque, pas sur le motif. Un seul cadre de motif, pas de bande de motif distincte.
- Références : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, `src/pages/Remunerations.css`, `src/components/EmployeeLayout.jsx` et le tableau de bord existant.

## Structure et périmètre

1. Habillage spécifique au tableau de bord : navigation propre à l'employé, entreprise, profil, déconnexion ; les autres pages de l'espace employé ne sont pas redessinées dans cette passe. Les destinations et les options activées restent celles de la navigation existante.
2. Bloc d'accueil supérieur encadré de bogolan : nom du portail, salutation, date, identité employé.
3. « Ma journée » : pointages d'arrivée et de départ enregistrés, planning, pause prévue, jour de repos, accès aux horaires si l'option est activée.
4. Synthèses des heures semaine/mois, congés en attente, tâches actives et bulletins disponibles ; raccourcis vers les pages existantes selon les modules activés.
5. Conserver l'authentification, les requêtes et les calculs métier existants. Ne pas inventer de pointage, de jours ou d'objectifs, de solde, de liste détaillée, de lieu de travail ou de données de paie montrés dans la maquette. Pas de bouton de pointage nouveau.
6. Prévoir chargement, absence de planning, repos, aucune donnée, erreur et petits écrans. Les statuts sont écrits et les commandes navigables au clavier.

## Formes et interdits

- Papier, cadres d'encre et ombres dures de la charte ; jetons existants uniquement. Pas de flou, ni couleur en dur, ni nouveau composant métier.
- Pas de navigation administrateur, pas de sélection d'une autre entreprise, pas de modules désactivés ni de données fictives.
- La mise en page doit rester lisible en clair et en sombre et ne pas toucher aux pages voisines.

## Recette

- Le cadre bogolan entoure bien les quatre côtés du bloc supérieur ; les textes restent sur la plaque intérieure.
- Vérifier données réelles, statuts, planning, modules activés ou désactivés, navigation, déconnexion, chargement et erreur.
- Vérifier graphiquement bureau/mobile et thèmes clair/sombre ; les captures 1440 px sont requises avant fusion.

## Résultat

- 7 tests ciblés réussis : données, options, planning, erreurs, navigation, déconnexion et thème. Suite complète : 230 fichiers et 3 296 tests réussis avant le dernier ajustement d'affichage du logo ; tests ciblés relancés après cet ajustement.
- Build Vite réussi avec variables Supabase fictives ; porte lint CI : 0 erreur, 7 avertissements existants.
- Audit strict global de charte : non conforme (C1, C9 et C10 en écart ; C2 et C6 conformes). Les nouvelles feuilles utilisent les jetons, sans couleur en dur ni ombre floue.
- Captures réelles clair et sombre à 1440 px et vérification mobile : non réalisées, navigateur système indisponible. La revue visuelle et les portes de fusion restent à faire ; aucune conformité visuelle n'est déclarée.

## Correctif du logo et des pointages

- Réutiliser le vrai logo `EnCheckBrandMark` dans la navigation du tableau de bord.
- Permettre en lecture seule les pointages de l'employé authentifié, dans son entreprise, tout en conservant les politiques restrictives existantes. Aucun droit d'écriture ajouté.
- Utiliser le fuseau de l'entreprise pour le jour et l'heure, et ne pas masquer les pointages si une autre rubrique échoue. La migration SQL doit être appliquée à la base pour que le correctif de lecture soit actif.
- Tests : 14 ciblés et 3 303 sur 232 fichiers réussis ; build réussi ; lint CI sans erreur, avec 7 avertissements préexistants. Audit strict global non conforme (C1, C9, C10). Revue visuelle non réalisée.

## Identité de la barre latérale employé — maquette choisie

- Le fondateur a choisi la deuxième des nouvelles propositions pour l'identité haute de la barre et demandé son implémentation : grand logo En-Check au-dessus de la marque, double filet, puis logo et nom de l'entreprise souligné. La maquette locale `maquettes/proposition-identite-barre-employe.png` illustre cette zone ; ses liens et données fictives ne sont pas repris.
- Le composant partagé concerne aussi les autres pages employé déjà raccordées. Conserver logo réel, nom réel ou repli existant, liens et modules conditionnels, profil, thème, déconnexion et commande de fermeture mobile. Aucun nouveau bouton ni modification métier. Jetons existants, clair et sombre ; noms longs et logo absent restent lisibles.

### Résultat — identité de la barre

- Logo En-Check intact, agrandi et placé au-dessus du nom ; double filet, puis logo d'entreprise respectant ses proportions et nom souligné. Données, menu et actions inchangés.
- 33 tests ciblés réussis ; build réussi et porte ESLint : 0 erreur, 8 avertissements préexistants. Audit strict global toujours non conforme (C1 3 720 occurrences, C9 105 ombres, C10 307 rayons), sans nouvel écart dans les changements.
- Captures clair et sombre à 1440 px : `docs/captures/barre-employe-identite-clair.png` et `docs/captures/barre-employe-identite-sombre.png`, avec entreprise et session simulées. Contrôle navigateur à 390 px, y compris nom long, ouverture et fermeture du menu, aucun débordement ; pas de session réelle vérifiée.

## Retouche demandée — identité de l'entreprise seule

- Retirer de la barre employé le logo et le texte En-Check ainsi que leur double filet, conserver l'identité de l'entreprise et ses données réelles. Sous le nom, deux traits de feutre légèrement inclinés ; fermeture mobile, navigation, thème et déconnexion conservés.

### Résultat — retouche de la barre

- Bloc En-Check et double filet supprimés ; bloc entreprise conservé avec deux traits inclinés. Bouton de fermeture mobile conservé hors de l'ancien bloc.
- 34 tests ciblés réussis ; build réussi ; porte ESLint : 0 erreur, 7 avertissements préexistants. Audit strict global inchangé : C1 3 720 occurrences, C9 105 ombres, C10 307 rayons.
- Captures clair et sombre 1440 px mises à jour (`docs/captures/barre-employe-identite-clair.png` et `docs/captures/barre-employe-identite-sombre.png`) avec données simulées. Navigateur : nom long, mobile 390 px, fermeture du menu et absence de débordement vérifiés ; pas de session réelle.
