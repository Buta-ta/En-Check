# Fiche de page — Socle juridique

> Une page = une branche = une fiche. Cette fiche est le contrat : elle dit ce
> qui est autorisé, ce qui est interdit, et comment la page a été notée. Rien
> n'est codé tant que la fiche n'est pas lue.

## 1. Identité de la page

| Champ | Valeur | Décision |
|---|---|---|
| Route | `/socle-juridique` | — |
| Nom affiché | Socle juridique | — |
| Motif (bande) | `korhogo` (famille « intérieur de la maison », comme Messages système et Analytics) | D-004 |
| Position du motif | bandeau 76 px en haut (+ 32 px en bas si longue) | D-003 |
| Thèmes | clair par défaut + sombre (1 bouton) | D-005 |
| Accès | **super-administrateur uniquement** (`AdminRoute requireSuperAdmin`) | — |

**Pourquoi cette page et pas un onglet.** Elle ne règle rien pour un client :
elle met à jour **la loi elle-même**. Aucun concurrent ne laisse un client
toucher au socle (Silae pousse 900 conventions depuis son équipe légale,
PaySpace pousse la législation centralement). Ici, l'éditeur du produit, c'est
En-Check — donc l'outil est interne, et il vit dans « En-Check interne ».

**Ce que la page ne fait pas, et qui est écrit à l'écran :** le socle n'est
**pas encore branché** aux calculs de paie. Cette page enregistre et prouve ;
elle ne change aucun bulletin.

## 2. La structure (avant d'habiller)

| # | Bloc | Contenu | Règle |
|---|---|---|---|
| 1 | Bandeau motif | `PageCulturalBand` motif = `korhogo` | D-003 : 76 px, pas de texte dessus |
| 2 | Titre + sous-titre | h1 20 px/700 + micro 11 px | D-013 |
| 3 | Bande d'état | combien de clés, combien de sources, combien de valeurs non revérifiées depuis 12 mois | D-009 : les mots avant les couleurs |
| 4 | Sélecteur de pays | un segment par pays qui a des règles | — |
| 5 | Tableau des règles | domaine, clé, valeur, unité, article, source, date d'effet, âge de la vérification | Kit v1.3 : 1 action/ligne, 25 lignes/page, pas de zébrures |
| 6 | Panneau d'écriture | 4 champs obligatoires : valeur, date d'effet, source, motif (+ article) | D-020 : carte 560 px, 2 boutons max |
| 7 | Registre des sources | référence, URL, niveau de preuve, date de lecture | lecture seule |

**Interdit sur cette page :**
- [x] une couleur seule pour exprimer un état (D-009) — l'âge de la vérification porte toujours son mot
- [x] une modale de plus de 8 champs (D-020) — le panneau en compte 5
- [x] un troisième bouton d'action sur une ligne de tableau (D-017)
- [x] une tuile bento (D-014)

## 3. Les formes autorisées (sur les 18)

| Objet | Forme retenue | Où / pourquoi |
|---|---|---|
| Bouton | Pleine (1×) + Contour | « Enregistrer une version » = principale, « Annuler » = secondaire |
| Champ | Cadre | formulaire d'écriture |
| Badge | Pilule (état courant) + Tampon (état figé) | « à jour », « non revérifiée », « source insuffisante » |
| Message | Bandeau (succès) + Carte (erreur bloquante) | refus d'écriture motivé |
| Tableau | Filets + pagination 25 lignes | liste des règles |

## 4. Les mesures (valeurs exactes)

| Élément | Valeur | Échelle |
|---|---|---|
| Titre h1 | 20 px / 700 | D-013 |
| Corps | 14 px / 400 | D-013 |
| Micro | 11 px / 400 | D-013 |
| Espacements | 4 / 8 / 12 / 16 / 24 / 32 / 48 | D-013 |
| Rayons | 6 / 8 / 11 / 12 / 999 | D-016 |
| Carte du panneau | rayon 8 · padding 24 · contour 2 px | D-016 / D-020 |
| Tableau | lignes 34 px · 1 action/ligne · 25 lignes/page | Kit v1.3 |

## 5. Les états (chacun nommé, chacun codé)

| État | Ce qui s'affiche | Règle |
|---|---|---|
| Chargement | « Lecture du socle… », sans chiffre inventé | — |
| Vide | « ce pays n'a aucune règle enregistrée » + 1 action | D-008 |
| Erreur | carte : le message rendu par la base, jamais un message générique | — |
| Données | tableau 25 lignes, pagination | — |
| Refus | la raison exacte : source absente, source non lue, citation absente, valeur hors bornes | le refus se voit avant l'enregistrement |
| Non revérifié | « non revérifiée depuis N mois » | jamais une couleur seule |

## 6. Captures (obligatoires avant merge)

| Fichier | Vue | |
|---|---|---|
| `docs/captures/socle-juridique-clair.png` | 1440 px, thème clair | **à produire** |
| `docs/captures/socle-juridique-sombre.png` | 1440 px, thème sombre | **à produire** |

⚠️ **Échec constaté le 24/10/2026 :** `npx playwright install chromium-headless-shell`
rend « Download failure, code=1 » dans cette sandbox. La capture n'a donc pas pu
être produite. Ce n'est pas un refus de la faire : c'est un outil indisponible,
et le dire vaut mieux que de coller une capture d'une autre page.

⚠️ **Non produites dans ce lot.** La page lit des RPC qui n'existent qu'après
application de la migration ; sans base, elle n'affiche que son état d'erreur.
La capture d'erreur est produite ; les deux captures de données le seront au
premier passage sur la base de recette. C'est une dette déclarée, pas un oubli.

## 7. Notation

| Porte | Résultat |
|---|---|
| C1–C12 (`npm run charte`) | **aucun FAIL imputable à ce lot** (C1/C9/C10 restent en écart sur 182/104/320 fichiers **préexistants**) |
| V1–V5 (captures) | **non faites** — Playwright n'a pas pu télécharger son navigateur dans la sandbox (`Download failure`) |
| Total | **non notée** |

## 8. Dérogations

| D-0xx | Objet | Raison | Date | |
|---|---|---|---|---|
| — | aucune | — | — | |

## 9. Déclaration

- [x] Fiche lue et remplie avant code
- [x] `npm run charte` exécuté — aucun FAIL imputable à cette page
- [ ] 2 captures 1440 px (clair + sombre) — **dette déclarée** (voir §6)
- [x] Aucune décision contournée silencieusement
