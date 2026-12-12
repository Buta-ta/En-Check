# Fiche de page — Contrat

> Une page = une branche = une fiche. Cette fiche est le contrat : elle dit ce
> qui est autorisé, ce qui est interdit, et comment la page a été notée. Rien
> n'est codé tant que la fiche n'est pas lue.

## 1. Identité de la page

| Champ | Valeur | Décision |
|---|---|---|
| Route | `/contrat/:id` | — |
| Nom affiché | Contrat | — |
| Motif (bande) | `zoulou` — celui des Employés, dont cette page est le dossier | D-004 |
| Position du motif | bandeau 76 px en haut | D-003 |
| Thèmes | clair par défaut + sombre (1 bouton) | D-005 |
| Accès | administrateur d'entreprise et super-administrateur (`AdminRoute`) | — |

**Pourquoi cette page et pas un quatrième onglet dans la fiche.**
Le contrat d'un salarié est éclaté sur trois écrans : le type et les dates
dans la fiche salarié, les heures et la rémunération dans Rémunérations,
l'essai nulle part. Aucun de ces écrans ne dit si **l'ensemble** tient debout
face à la loi. Cette page réunit les trois sources et rend un constat.

**Ce que la page ne fait pas, et qui est écrit à l'écran :**

- elle **n'écrit rien** — chaque correction renvoie à l'écran qui possède la
  donnée, pour qu'il n'y ait pas deux endroits où la même valeur peut diverger ;
- elle **ne génère aucun contrat type** — R4 a tranché : vérifier, pas produire.
  Un document généré aurait l'air d'un contrat, et un contrat qui n'est pas le
  vôtre est pire qu'aucun contrat ;
- elle **ne lit pas le document signé** — elle confronte les données de la
  fiche aux textes. Un contrat peut être irrégulier pour une clause qu'aucun
  champ ne porte, et le produit ne le verra pas. La page le dit dans une note
  en bas de page, pas en petits caractères.

## 2. La structure (avant d'habiller)

| # | Bloc | Contenu | Règle |
|---|---|---|---|
| 1 | Bandeau motif | `PageCulturalBand pathname="/contrat"` | D-003 : 76 px, pas de texte dessus |
| 2 | Titre + sous-titre | h1 20 px/700 + micro 11 px | D-013 |
| 3 | Fiche du contrat | nom, matricule, entreprise, pays, type, embauche, terme, durée, essai | lecture seule |
| 4 | Échéance | « tombe dans N jours » / « est passé depuis N jours » | D-009 : le mot porte le statut |
| 5 | Vérification | `VerificationContrat` — la fiche pays confrontée à la saisie | R4 : vérifier, jamais générer |
| 6 | Où corriger | une phrase renvoie à « Poste & contrat » de la fiche salarié | aucune écriture ici |
| 7 | Limite | ce que la page ne peut PAS voir | texte plein, pas une note de bas de page |

**Interdit sur cette page :**
- [x] un bouton d'écriture — la page est en lecture seule, et le dit
- [x] un document généré, un modèle, un téléchargement (R4)
- [x] une couleur seule pour exprimer une échéance (D-009)
- [x] une tuile bento (D-014)

## 3. Les formes autorisées (sur les 18)

| Objet | Forme retenue | Où / pourquoi |
|---|---|---|
| Bouton | Contour | « Retour », « Réessayer » — aucune action principale : il n'y a rien à valider |
| Badge | — | aucun statut figé sur cette page |
| Message | Carte (erreur bloquante) | salarié introuvable, lecture échouée |
| Liste de définitions | Filets | les six champs du contrat |
| Note | Texte + icône | « où corriger » et « ce que la page ne voit pas » |

## 4. Les mesures (valeurs exactes)

| Élément | Valeur | Échelle |
|---|---|---|
| Titre h1 | 20 px / 700 | D-013 |
| Corps | 14 px / 400 | D-013 |
| Micro | 11 px / 400 | D-013 |
| Espacements | 4 / 8 / 12 / 16 / 24 / 32 / 48 | D-013 |
| Rayons | 6 (bouton, champ) · 8 (carte, message) | D-016 |
| Contour actif | 2 px encre | D-016 |

## 5. Les états (chacun nommé, chacun codé)

| État | Ce qui s'affiche | Règle |
|---|---|---|
| Chargement | « Lecture du contrat… », sans chiffre inventé | — |
| Erreur | « Ce salarié n'existe pas, ou vous n'y avez pas accès. » + Réessayer | le message nomme la cause, pas « une erreur est survenue » |
| Sans profil de paie | « non renseignée » — jamais 40 h supposées | c'est un défaut de donnée, pas un temps plein |
| Sans terme | « sans terme » | un CDI n'a pas d'échéance ; on ne l'invente pas |
| Données | la fiche + la vérification + la limite | — |

## 6. Captures (obligatoires avant merge)

| Fichier | Vue | |
|---|---|---|
| `docs/captures/contrat-clair.png` | 1440 px, thème clair | **à produire** |
| `docs/captures/contrat-sombre.png` | 1440 px, thème sombre | **à produire** |

⚠️ **Dette déclarée, même cause que la page Socle juridique** :
`npx playwright install chromium-headless-shell` rend « Download failure,
code=1 » dans cette sandbox (constaté le 24/10/2026). Les captures ne sont donc
pas produites. Ce n'est pas un refus de les faire : c'est un outil
indisponible, et le dire vaut mieux que de coller la capture d'une autre page.

## 7. Notation

| Porte | Résultat |
|---|---|
| C1–C12 (`npm run charte -- --strict`) | **aucun FAIL imputable à ce lot** (C1/C9/C10 restent en écart sur 182/106/320 fichiers **préexistants**) |
| V1–V5 (captures) | **non faites** — Playwright indisponible dans la sandbox |
| Total | **non notée** |

## 8. Dérogations

| D-0xx | Objet | Raison | Date | |
|---|---|---|---|---|
| — | aucune | — | — | |

## 9. Déclaration

- [x] Fiche lue et remplie avant code
- [x] `npm run charte -- --strict` exécuté — aucun FAIL imputable à cette page
- [ ] 2 captures 1440 px (clair + sombre) — **dette déclarée** (voir §6)
- [x] Aucune décision contournée silencieusement
- [x] Aucune valeur de couleur, d'ombre ou de rayon en dur dans `Contrat.css`

## 10. Ce que la page a corrigé en passant

Le profilage du contrat a mis au jour **deux trous de la fiche salarié**, tous
deux corrigés dans le même lot :

| Trouvaille | Constat | Correction |
|---|---|---|
| L'essai n'était enregistré nulle part | `controlerEssai` existait depuis R1, aucune colonne ne portait sa donnée : le contrôle ne s'exécutait jamais | champs `essai_jours` / `essai_renouvele` dans la fiche + migration `20261216090000_essai_contrat_colonnes.sql` |
| Le vocabulaire ne correspondait pas | la fiche enregistre `cadre / agent_maitrise / employe / ouvrier / stagiaire` ; la CCT raisonne en `occasionnel / execution / maitrise` | `categorieEssaiDepuisClassification` — un pont explicite, testé, qui refuse d'inventer une catégorie pour un stagiaire |
