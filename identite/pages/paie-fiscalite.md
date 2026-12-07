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
| Position du motif | bande de pied 32 px + cadre bogolan autour du bloc de tête (existant) | D-003 |
| Thèmes | clair par défaut + sombre (1 bouton) | D-005 |

## 2. La structure (avant d'habiller)

Décris la page en blocs, du haut en bas. Un bloc = une intention.

| # | Bloc | Contenu | Règle |
|---|---|---|---|
| 1 | Bande de pied | `PageCulturalBand` placement=bottom, motif bogolan, 32 px | D-003 : hauteur native, pas de texte dessus |
| 2 | Bloc de tête encadré | Cadre bogolan 26 px, retour, marque, titre, entreprise, pays/devise | Repris des Retards (27/11), collant |
| 3 | Onglets sections | 3 boutons onglet : Bulletins, Fiscalité, Paramètres | Badge — Onglet (statut provisoire) |
| 4 | Sélecteur « Rubrique » | Champ cadre déroulant, affiche l'onglet actif, liste les rubriques de la section | Champ — Cadre |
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
| Titre h1 | 17 px / 700 | bloc de tête repris des Retards (27/11) |
| Sous-titre | 9 px / 700, espacement 1,3 px | bloc de tête |
| Corps | 14 px / 400 | D-013 |
| Micro | 11 px / 400 | D-013 |
| Espacements | 4 / 8 / 12 / 16 / 24 / 32 / 48 | D-013 |
| Rayons | 6 / 8 / 11 / 12 / 999 | D-016 |
| Bouton retour | 36 px, rayon 999, contour 1,5 px | bloc de tête |
| Sélecteur Rubrique | rayon 6, contour 2 px encre, fond var(--charte-surface) | Champ — Cadre, D-016 |
| Onglet actif | `aria-current="page"`, accent `--charte-aplat` | Badge — Onglet |

## 5. Les états (chacun nommé, chacun codé)

| État | Ce qui s'affiche | Règle |
|---|---|---|
| Chargement | `PaieWalletLoader`, sans texte inventé | |
| Vide | « Les modules Paie et Fiscalité ne sont pas activés » | message texte |
| Erreur | carte d'erreur : message + bouton Réessayer | 1 action |
| Données | volet de la section active, onglet Rubrique sélectionné | |

## 6. Captures (obligatoires avant merge)

| Fichier | Vue | |
|---|---|---|
| `docs/captures/paie-fiscalite-clair.png` | 1440 px, thème clair | |
| `docs/captures/paie-fiscalite-sombre.png` | 1440 px, thème sombre | |

## 7. Notation

| Porte | Résultat |
|---|---|
| C1–C12 (`npm run charte`) | C2 ✓ · C6 ✓ · C1 ✗ (dette préexistante dépôt, 0 hex ajouté par cette page) · C9 ✗ (dette préexistante, 0 ombre floue ajoutée) · C10 ✗ (dette préexistante, 0 rayon hors liste ajouté — rayon 6 via jeton) · C8/C11/C12 N/A (kit non encore écrit) |
| V1–V5 (captures) | à fournir (2 captures 1440 px clair + sombre) |
| Total | page mesurée, aucun écart nouveau introduit |

Légende : 100 = fusion immédiate · 85–99 = fusion, écarts notés ici · 60–84 = retour, critères nommés · < 60 = code jeté, temps 2 repris.

## 8. Dérogations

| D-0xx | Objet | Raison | Date | |
|---|---|---|---|---|
| | | | | |

*(aucune dérogation ici = ligne « aucune »)*

## 9. Déclaration

- [x] Fiche lue et remplie avant code
- [x] `npm run charte` exécuté — aucun écart nouveau introduit par cette page (C1/C9/C10 = dette préexistante du dépôt)
- [ ] 2 captures 1440 px (clair + sombre) — à fournir par le fondateur au rendu
- [x] Aucune décision contournée silencieusement
- [x] Signé : agent En-Check — Date : 08/11/2026
