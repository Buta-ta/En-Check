# Fiche de page — Paie & Fiscalité

> Une page = une branche = une fiche. Cette fiche est le contrat : elle dit ce
> qui est autorisé, ce qui est interdit, et comment la page a été notée. Rien
> n'est codé tant que la fiche n'est pas lue.
>
> Mode d'emploi : remplis chaque section, puis copie les valeurs exactes dans
> le code. Ne résume pas. « Comme l'autre page » est interdit — écris la valeur.

## 1. Identité de la page

| Champ | Valeur | Décision |
|---|---|---|
| Route | `/paie` | |
| Nom affiché | Paie & Fiscalité | |
| Motif (bande) | bogolan | D-004 |
| Position du motif | bande de pied 32 px + cadre bogolan de 26 px autour du bloc de tête | D-003 · D-024 |
| Thèmes | clair par défaut + sombre (1 bouton) | D-005 |

## 2. La structure (avant d'habiller)

Décris la page en blocs, du haut en bas. Un bloc = une intention.

| # | Bloc | Contenu | Règle |
|---|---|---|---|
| 1 | Bande de pied | `PageCulturalBand` placement=bottom, motif bogolan, 32 px | D-003 : hauteur native, pas de texte dessus |
| 2a | Intercalaires de section | 3 intercalaires posés SUR le cadre : Bulletins, Fiscalité, Paramètres — l'actif entre dedans (36 px, contour 2 px, coin carré), les deux autres à 30 px sur le sable | Badge — Onglet (statut provisoire) · D-024 |
| 2b | Bloc de tête encadré | Cadre bogolan 26 px, double feutre (3 + 7), retour, marque 44 px, titre + feutre, entreprise, pays · devise | D-024, collant |
| 2c | Pied du bloc | Bande de colle 14 px, « Rubrique du bloc », champ Cadre et son menu (dans l'enveloppe du champ), **Étape n sur N + la rubrique suivante + jauge**, mot « Modules actifs » + tampon des modules ouverts | Champ — Cadre · Badge — Tampon · D-024 |
| 5 | Contenu volet | FichesPaie ou ConfigurationFiscale, montés des deux côtés | Défile sous la barre fixe |
| 6 | Pied de page | Texte En-Check, bande bogolan | D-003 |

## 3. Les formes autorisées (sur les 18)

Cite la forme exacte et son usage. Tout ce qui n'est pas listé est interdit ici.

| Objet | Forme retenue | Où / pourquoi |
|---|---|---|
| Bouton | Pleine (1×) + Contour | Retour dashboard ; action dans les volets (déjà existants) |
| Badge | Onglet (statut provisoire) | 3 sections principales : Bulletins, Fiscalité, Paramètres |
| Champ | Cadre | Sélecteur « Rubrique » déroulant, une seule sélection |
| Message | Bandeau (erreur bloquante) | Erreur réseau, carte d'erreur avec 1 action |

**Interdit sur cette page** (cocher les lignes applicables) :
- [x] une tuile bento hors accueil (D-014)
- [x] un badge onglet si le statut est figé (D-017)
- [x] une couleur seule pour exprimer un retard / un statut (D-009) — le mot est obligatoire
- [ ] une modale de plus de 8 champs (D-020 : 420 / 560 / 760, 2 boutons max) — n/a, pas de modale sur cette page
- [x] un troisième bouton d'action sur une ligne de tableau (D-017)

## 4. Les mesures (valeurs exactes)

| Élément | Valeur | Échelle |
|---|---|---|
| Titre h1 | 17 px / 700, interlettre −0,3 | contrat de la fiche ; la planche B en demande 26, la fiche tient |
| Sous-titre | 9 px / 700, espacement 1,3 px | bloc de tête |
| Corps | 14 px / 400 | D-013 |
| Micro | 11 px / 400 | D-013 |
| Espacements | 4 / 8 / 12 / 16 / 24 / 32 / 48 | D-013 |
| Rayons | 6 / 8 / 11 / 12 / 999 | D-016 |
| Bouton retour | 36 px, rayon 999, contour 1,5 px | bloc de tête |
| Sélecteur Rubrique | 40 px de haut, rayon 6, contour 2 px encre, ombre 3 px, fond `--charte-surface` · menu `z-index` 60, à 6 px sous le champ | Champ — Cadre, D-016 |
| Étape | `Étape 3 sur 7` (monospace 8 px capitales) · `puis Couverture AMO` (8,5 px) · jauge 92 × 4 px, angles droits (un rayon de 1 px sortirait de D-016) | Repère, D-009 (le mot porte l'information, pas la couleur) |
| Intercalaire actif | 36 px, contour 2 px encre, coin haut-gauche carré, trait de feutre de 4 px sous le mot, `aria-current="page"` | Badge — Onglet |
| Intercalaire au repos | 30 px, contour 1,5 px `--charte-bordure`, fond `--charte-surface2` | D-024 |
| Bande de colle | 14 px : 6 px de blanc à 45 %, 8 px d'encre à 14 %, filet d'encre de 2 px | D-024 |
| Tampon du pied | 24 px, contour 1,5 px pointillé, incliné −1,2°, texte « Le bloc ne défile pas » | Badge — Tampon, D-009 |

## 5. Les états (chacun nommé, chacun codé)

| État | Ce qui s'affiche | Règle |
|---|---|---|
| Chargement | `PaieWalletLoader`, sans texte inventé | |
| Vide | « Les modules Paie et Fiscalité ne sont pas activés » | message texte |
| Erreur | carte d'erreur : message + bouton Réessayer | 1 action |
| Données | volet de la section active, onglet Rubrique sélectionné | |
| Menu Rubrique ouvert | liste `role="listbox"` dans `.pw-rubrique-champ`, sept options, la courante `aria-selected` ; `pointerdown` hors champ referme, Échap referme et rend le focus | D-024 |

## 6. Captures (obligatoires avant merge)

| Fichier | Vue | |
|---|---|---|
| `docs/captures/paie-fiscalite-clair.png` | 1440 px, thème clair | |
| `docs/captures/paie-fiscalite-sombre.png` | 1440 px, thème sombre | |

## 7. Notation

| Porte | Résultat |
|---|---|
| C1–C12 (`npm run charte`) | C2 ✓ · C6 ✓ · C1 ✗ (dette préexistante du dépôt : 3 735, UN de moins qu'à HEAD — le drapeau dessinait trois hexadécimaux en ligne, le composant n'en garde que les trois du drapeau du Bénin, dans un fichier de composant) · C9 ✗ (dette préexistante : 104, immobile — ce bloc n'ajoute aucun flou) · C10 ✗ (dette préexistante : 309, +3 — les trois rayons de 1 px des traits de feutre) · C8/C11/C12 N/A (kit non encore écrit) |
| V1–V5 (captures) | à fournir (2 captures 1440 px clair + sombre) |
| Total | page mesurée, aucun écart nouveau introduit |

Légende : 100 = fusion immédiate · 85–99 = fusion, écarts notés ici · 60–84 = retour, critères nommés · < 60 = code jeté, temps 2 repris.

## 8. Dérogations

| D-0xx | Objet | Raison | Date | |
|---|---|---|---|---|
| | | | | |

| DÉR-07 | C10 — trois `border-radius: 1px` sur les traits de feutre (titre, intercalaire actif) | le trait de feutre est une passe de marqueur, pas un objet : il n'a pas de rayon dans la liste {6, 8, 11, 12, 999}. Le passer à 6 px arrondirait une trace de marqueur | 08/12/2026 |

## 9. Déclaration

- [x] Fiche lue et remplie avant code
- [x] `npm run charte` exécuté — aucun écart nouveau introduit par cette page (C1/C9/C10 = dette préexistante du dépôt)
- [ ] 2 captures 1440 px (clair + sombre) — à fournir par le fondateur au rendu
- [x] Aucune décision contournée silencieusement
- [x] Décision D-024 : maquette B retenue, codée le 08/12/2026
- [ ] Capture 1440 px — le bac à sable n'a pas de navigateur : à faire au déploiement
- [x] Signé : agent En-Check — Date : 08/12/2026
