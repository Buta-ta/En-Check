# ORDRE DE TRAVAIL — Simulateur de paie béninois

**Destinataire : développeur (humain ou IA).**
**Dépôt : `Buta-ta/En-Check`. Branche de travail : `arena/e05b609a-en-check`.**
**Date : 24 octobre 2026.**

---

## 0. En une phrase

Construire un simulateur qui permet à un dirigeant de **simuler sa vraie
paie**, de **voir ce que chaque règle ambiguë change en francs**, et de
**choisir lui-même** — sans jamais toucher aux bulletins déjà remis.

**Ce qui existe ne le permet pas.** Voir §1.

---

## 1. Audit de l'existant — six manques, avec preuve

**Fichier audité : `src/pages/ConfigurationFiscale.jsx`, lignes 644-682.**
État : un « Aperçu de simulation » qui prend un brut, une situation de
famille, un nombre d'enfants, et affiche 6 cartes.

### Manque 1 — L'ORTB n'est jamais calculé

**Ligne 656 :**
```js
const tax = TaxationService.calculateIncomeTax(taxable, taxBrackets || [], calculationRules || {}, parts)
```

**Signature réelle** (`taxationService.js` l. 387) :
```js
static calculateIncomeTax(taxableIncome, taxBrackets, calculationRules, fiscalParts = 1, moisDePaie = 0)
```

**`moisDePaie` vaut toujours 0.** Or la redevance ORTB ne se produit que si
`moisDePaie > 0` (`taxationService.js` l. 714-728).

> **Conséquence : le simulateur n'affiche jamais les 1 000 F de mars ni les
> 3 000 F de juin. Le net affiché est faux tous les mois où l'ORTB est dû.**

### Manque 2 — Aucune règle alternative, aucun écart

Le simulateur lit `contributions` et `taxBrackets` de la configuration
**réelle** de l'entreprise. Il n'existe :

- ni notion de **variante** (« 5 tranches / 6 tranches »),
- ni **comparaison** entre deux mesures,
- ni **affichage de l'écart**.

Le dirigeant voit **un** chiffre. Il ne peut pas savoir **ce qu'il aurait
donné avec l'autre lecture** — donc il ne choisit rien.

### Manque 3 — Pas de mois de paie en entrée

Aucun sélecteur de mois. Le mois est une donnée **essentielle** au Bénin :
l'ORTB tombe en mars et en juin, et l'exonération de juin s'applique
**au-dessous de 60 000 F seulement**.

### Manque 4 — La part patronale n'est pas ventilée

Le simulateur affiche `social.totalEmployer` en une ligne. Il ne distingue
pas :

- **retraite 6,4 %**,
- **prestations familiales 9 %**,
- **risques professionnels 1 à 4 %** ← celle qui manque le plus souvent,
- **VPS 4 %**.

**Or c'est précisément cette ventilation qui révèle un taux de risques
absent.** Une seule ligne agrégée le cache.

### Manque 5 — Aucune trace du choix

Rien n'enregistre **qui a choisi quoi, quand, sur quelle source, avec quel
écart**. Un choix non tracé ne se défend pas en contrôle.

### Manque 6 — L'AMO n'existe pas

Aucune ligne AMO, ni en cotisation, ni en prime, ni en retenue.

---

## 2. Ce que le moteur sait déjà, et qu'il ne faut PAS réécrire

**Ne pas réécrire le calcul fiscal.** Il est testé (31 tests) et il est
juste. Voici ce qui existe et qu'il suffit de brancher.

| Mécanisme | Où | À utiliser pour |
|---|---|---|
| Cotisations (salarié / patronal / plafonds / fixe / % ) | `calculateSocialContributions`, l. 208 | CNSS, VPS, AMO |
| Base de cotisation paramétrable | `_getCalculationBase`, l. 289 | ⚠️ ne gère que `gross_salary` |
| **Charges déductibles de la base ITS** | `calculateTaxableIncome`, l. 302-309 | **la base ITS « brut − CNSS »** |
| Abattements (%, fixe, plafond, annuel) | l. 311-340 | déjà là |
| Arrondi de la base au multiple inférieur | l. 366-377 | CGI 514 §4 |
| Barème par tranches | `calculateIncomeTax` | CGI 125 |
| Arrondi de l'impôt au multiple | l. 702-706 | CGI 514 §5 |
| **Redevance fixe par mois de paie** | l. 709-728 | **ORTB mars / juin** |
| Drapeau « impôt à vérifier » | `impotEstAVerifier` | blocage avant remise |

> **Point important :** la déduction « brut − CNSS » **n'a pas besoin d'être
> inventée**. `charges_deductibles` la fait déjà : c'est un tableau de codes
> de cotisations salariales à retirer de la base. Il suffit de l'exposer dans
> l'interface. **Ne pas écrire un second mécanisme.**

---

## 3. Les quatre règles à rendre choisissables

**Chaque règle doit afficher : son libellé, sa source, l'alternative, et
l'écart en francs sur le salaire simulé.**

### Règle ① — Nombre de tranches de l'ITS

| Valeur | Source | Statut |
|---|---|---|
| **5 tranches**, dernière à 30 % au-delà de 500 000 F | **CGI art. 125** | recommandé |
| 6 tranches, avec 40 % au-delà de 1 000 000 F | usage constaté, **aucun article cité** | alternative |

**Écart mesuré** (vérifié) :

| Revenu imposable | 5 tranches | 6 tranches | Écart |
|---|---|---|---|
| 310 433 | 35 400 | 35 400 | **0** |
| 500 000 | 71 500 | 71 500 | **0** |
| **1 000 000** | **221 500** | **221 500** | **0** |
| 1 500 000 | 371 500 | 421 500 | **+50 000** |

> **EXIGENCE : quand l'écart est nul, l'interface doit afficher
> « aucune différence en dessous de 1 000 000 F de revenu imposable. »**
> Sans cette phrase, l'utilisateur croit que son choix est neutre.
> **C'est l'exigence la plus importante de tout ce document.**

### Règle ② — Base de l'ITS

| Valeur | Source | Statut |
|---|---|---|
| **Brut fiscal** | **CGI art. 122-123** | recommandé |
| Brut − CNSS salariale | usage majoritaire, **aucun article** | alternative |
| Brut − CNSS − AMO | usage minoritaire | alternative |

**Écart mesuré sur 239 673,74 F :**

| Base | ITS |
|---|---|
| Brut | **22 350** |
| Brut − CNSS | **21 150** (−1 200) |
| Brut − CNSS − AMO | **21 000** (−1 350) |

**Mise en œuvre :** utiliser `charges_deductibles`.
`[]` → brut. `['CNSS_SAL']` → brut − CNSS.

### Règle ③ — Taux du VPS

| Valeur | Source | Statut |
|---|---|---|
| **4 %** | CGI | recommandé |
| **2 %** (enseignement privé) | CGI | alternative |

**Écart mesuré :** 239 673,74 × 4 % = **9 587** ; × 2 % = **4 793**.

### Règle ④ — Taux de risques professionnels — **PAS UN CHOIX**

**C'est une saisie obligatoire, pas un menu.**

La CNSS l'attribue **selon l'activité de l'entreprise**, et il est attaché à
son **numéro employeur**. Fourchette légale : **1 % à 4 %**.

- **Ne jamais mettre une valeur par défaut.**
- **Ne jamais proposer un choix parmi 1-2-3-4 %** : ce serait inviter à
  déclarer un taux plus bas que le sien.
- **Champ vide = calcul bloqué**, avec le message :
  *« Le taux de risques professionnels n'est pas renseigné. Il figure sur
  votre notification d'affiliation CNSS. »*

**Pourquoi :** sur 6 salariés à 300 000 F (masse 21 600 000 F/an), passer de
1 % à 4 % change **648 000 F/an** (3 points × 21 600 000). Le montant total de
la cotisation, lui, est de **216 000 F** à 1 % et **864 000 F** à 4 % — c'est
le TOTAL, pas l'écart. Confondre les deux fait annoncer une précision six fois
trop grande, et une erreur de ce genre suffit à faire rejeter un chiffre juste
par un fiscaliste. Un menu déroulant transforme cet écart en préférence.

---

## 4. L'AMO — obligation datée, non désactivable

**Décret n° 2025-672 du 29 octobre 2025.** Échéance : **29 octobre 2026**
(art. 23 : douze mois à compter de la publication).

| Obligation | Article |
|---|---|
| Couvrir chaque salarié, sans seuil d'effectif | 5 |
| Employeur ≥ **80 %** de la prime | 10 |
| Solde ≤ **20 %** retenu à la source | 10 |
| Police transmise à la CNSS | 23 |
| **200 000 F par salarié non affilié** | 25 |

**Données à saisir par salarié — aucune n'existe aujourd'hui :**

1. organisme assureur (ANPS ou assureur agréé) ;
2. **prime réelle du contrat** (pas le tarif de référence) ;
3. nombre d'ayants droit (conjoint + enfants **< 21 ans**, **max 4**) ;
4. part employeur (≥ 80 %) ;
5. part salariée (≤ 20 %).

**Tarif de référence** (si le contrat n'est pas connu) : **16 000 F/an par
adulte**, **9 000 F/an par enfant** → **1 333 F/mois** et **750 F/mois**.

**Exigences :**

- **Pas de bouton « activer l'AMO ».** Elle est due. Un interrupteur serait
  un interrupteur « prendre le risque de l'amende ».
- **La part salariale AMO n'entre PAS dans la base de l'ITS** (la règle ②
  « brut » reste cohérente : **rien** ne se déduit).

**Exemple de contrôle :** 6 salariés, chacun conjoint + 2 enfants.
Prime = 6 × (2 × 16 000 + 2 × 9 000) = **300 000 F/an** = 25 000 F/mois.
Part employeur **20 000 F/mois** (240 000 F/an), part salariée **5 000 F/mois**.
Amende si rien n'est fait : **1 200 000 F**.

---

## 5. Le modèle de données

### 5.1 Table des choix — nouvelle

```sql
create table public.payroll_rule_choices (
  id                  uuid primary key default gen_random_uuid(),
  enterprise_id       uuid not null references public.enterprises(id) on delete cascade,
  rule_key            text not null,   -- 'its_tranches' | 'its_base' | 'vps_taux'
  valeur              text not null,   -- '5' | '6' | 'brut' | 'brut_cnss' | '4' | '2'
  etat                text not null,   -- 'sourcee' | 'recommandee' | 'choisie'
  source_texte        text,            -- 'CGI art. 125'
  source_date         date,
  ecart_its           numeric,         -- écart mesuré au moment du choix
  ecart_net           numeric,
  salaire_reference   numeric,         -- le brut sur lequel l'écart a été mesuré
  choisi_par          uuid references public.admins(id),
  choisi_le           timestamptz not null default now(),
  actif               boolean not null default true
);
```

> **Pourquoi stocker l'écart ?** Parce qu'un choix se juge **au moment où il
> est fait**. Si le barème change ensuite, l'écart d'hier reste la preuve de
> ce qui a été décidé.

### 5.2 Taux de risques — nouvelle colonne, obligatoire à l'usage

```sql
alter table public.enterprise_payroll_config
  add column if not exists taux_risques_professionnels numeric(5,2);

alter table public.enterprise_payroll_config
  add column if not exists taux_risques_piece text;   -- référence de la notification CNSS
alter table public.enterprise_payroll_config
  add column if not exists taux_risques_le date;
```

**Contrainte applicative, pas SQL :** si `taux_risques_professionnels` est
`null`, **le calcul de la part patronale renvoie un blocage**, pas 0.

### 5.3 AMO — par salarié

```sql
create table public.employee_amo (
  employee_id        uuid primary key references public.employees(id) on delete cascade,
  organisme          text,
  prime_annuelle     numeric,     -- prime RÉELLE du contrat
  part_employeur_pct numeric default 80,
  nb_ayants_droit    int default 0,
  police_reference   text,
  date_effet         date
);
```

---

## 6. L'écran

**Créer `src/pages/SimulateurPaie.jsx`.** Ne pas gonfler
`ConfigurationFiscale.jsx` (1 287 lignes).

### Structure

```
┌─ ENTRÉES ────────────────────────────────────────────┐
│  Brut mensuel ................. [ 240 000 ]          │
│  Mois de paie ................. [ mars ▾ ]           │
│  Situation de famille ......... [ — ]   Enfants [0]  │
│  Nombre de salariés (option) .. [ 6 ]                │
└──────────────────────────────────────────────────────┘

┌─ RÈGLES APPLIQUÉES À CETTE SIMULATION ───────────────┐
│ ① Tranchages ITS   ● 5 (CGI 125)  ○ 6               │
│                    ⓘ identique jusqu'à 1 000 000 F  │
│ ② Base ITS         ● Brut  ○ Brut−CNSS  ○ Brut−CNSS−AMO │
│                    ⓘ écart : −1 200 F               │
│ ③ VPS              ● 4 %   ○ 2 % (enseignement)     │
│                    ⓘ écart : −4 793 F               │
│ ④ Risques pro.     [ à saisir ]  ⛔ blocage si vide  │
│ ⑤ AMO              ▸ 80/20 · 1 067 F employeur ·     │
│                      267 F salarié  (non désactivable)│
└──────────────────────────────────────────────────────┘

┌─ RÉSULTAT ───────────────────────────────────────────┐
│  Brut ................................ 239 673,74    │
│  − CNSS salarié (3,6 %) .............. −8 628        │
│  − ITS ............................... −22 350       │
│  − ORTB (mars) ....................... −1 000        │
│  − AMO part salarié .................. −267          │
│  ══════════════════════════════════════════════      │
│  = NET À PAYER ....................... 207 428,74    │
│                                                      │
│  CÔTÉ EMPLOYEUR                                      │
│  + Retraite 6,4 % .................... +15 339       │
│  + Prestations familiales 9 % ........ +21 571       │
│  + Risques pro. [1,00 %] ............. +2 397        │
│  + VPS 4 % ............................ +9 587       │
│  + AMO part employeur ................ +1 067        │
│  ══════════════════════════════════════════════      │
│  = COÛT TOTAL ........................ 289 634,74    │
└──────────────────────────────────────────────────────┘

┌─ BOUTON ─────────────────────────────────────────────┐
│ [ Appliquer ces règles à ma paie ]                   │
│   → liste des changements chiffrés, puis confirmation │
│   → vaut pour la paie SUIVANTE, jamais le passé       │
└──────────────────────────────────────────────────────┘
```

### Comportements obligatoires

1. **Si une règle manque (④), le résultat affiche un blocage**, pas un
   chiffre. Le net est masqué.
2. **Chaque choix affiche son écart en francs.** Si l'écart est nul, afficher
   **pourquoi** et **à partir de quel montant il change**.
3. **Le VPS n'est jamais déduit du salarié.** Il apparaît uniquement côté
   employeur.
4. **Le mois de paie est passé** à `calculateIncomeTax` en 5ᵉ argument.
5. **« Appliquer » est un geste distinct.** Il écrit dans
   `payroll_rule_choices` + la configuration, avec confirmation chiffrée.
6. **Aucun bulletin remis n'est recalculé.** Jamais.

---

## 7. Cas de test — à écrire AVANT le code

**Règle du projet : les tests d'abord.** Chaque valeur ci-dessous est déjà
calculée et vérifiée. Le code doit les reproduire **au franc près**.

### 7.1 Cas de non-régression — les 5 bulletins réels d'EN-NOUS

**Configuration : 5 tranches, base = brut, VPS 4 % à la charge de
l'employeur, ORTB selon le mois, **sans AMO** (pour comparer à la recette
existante).**

| # | Période | Brut | CNSS sal. | ITS | ORTB | **Net** |
|---|---|---|---|---|---|---|
| 1 | mars | 239 673,74 | 8 628 | 22 350 | 1 000 | **207 695,74** |
| 2 | mars | 35 031,73 | 1 261 | 0 | 1 000 | **32 770,73** |
| 3 | avril | 264 791,00 | 9 532 | 26 660 | 0 | **228 599,00** |
| 4 | avril | 53 533,00 | 1 927 | 0 | 0 | **51 606,00** |
| 5 | octobre | 310 433,00 | 11 176 | 35 400 | 0 | **263 857,00** |

**Totaux : ITS 84 410 · CNSS salarié 32 524 · ORTB 2 000.**

### 7.2 Cas de bord

| Brut | Mois | Assiette | ITS | ORTB | Total impôt |
|---|---|---|---|---|---|
| 60 000 | juin | 60 000 | 0 | **0** | 0 |
| 60 001 | juin | 60 000 | 0 | **0** | 0 |
| 60 000 | mars | 60 000 | 0 | **1 000** | 1 000 |
| 1 000 000 | mars | 1 000 000 | 221 500 | **1 000** | 222 500 |
| 1 500 000 | juin | 1 500 000 | 371 500 | **3 000** | 374 500 |

> **Attention au cas 60 001 en juin :** le brut dépasse 60 000, mais
> **l'assiette arrondie retombe à 60 000**, donc l'ORTB **n'est pas dû**.
> Le seuil porte sur **l'assiette arrondie**, pas sur le brut. C'est un
> piège — écrire le test.

### 7.3 Cas d'équivalence des barèmes

| Revenu | 5 tranches | 6 tranches | Écart attendu |
|---|---|---|---|
| 310 433 | 35 400 | 35 400 | **0** |
| 1 000 000 | 221 500 | 221 500 | **0** |
| 1 500 000 | 371 500 | 421 500 | **+50 000** |

### 7.4 Cas de blocage

- Taux de risques `null` → **le calcul de la part patronale lève une erreur
  explicite**, il ne renvoie pas 0.
- Aucune règle « tranches » choisie → le simulateur utilise **5 tranches**
  et l'indique (« recommandation par défaut, non choisie »).

---

## 8. Ce qu'il ne faut PAS faire

**Ces interdits viennent d'erreurs déjà commises sur ce projet.**

1. **Ne pas réécrire le barème ni les arrondis.** Ils sont testés.
2. **Ne pas ajouter `if (aucune règle) return`** en tête d'une fonction de
   calcul. Une sortie rapide a déjà sauté la redevance ORTB sur ce projet.
3. **Ne pas appliquer les arrondis dans le désordre.** Ordre imposé :
   **base au millier → barème → impôt à la dizaine**.
4. **Ne pas déduire le VPS du salarié.** C'est l'erreur documentée dans
   `docs/COMPRENDRE-LA-PAIE-BENINOISE-explique.md`.
5. **Ne pas mettre de valeur par défaut sur le taux de risques.**
6. **Ne pas rendre l'AMO désactivable.**
7. **Ne pas recalculer un bulletin déjà remis.**
8. **Ne pas créer un second mécanisme de déduction de base** :
   `charges_deductibles` suffit.
9. **Ne pas mettre un `0` là où la donnée manque.** `0` est un chiffre,
   l'absence n'en est pas un.

---

## 9. Ordre d'exécution

| Étape | Quoi | Bloque |
|---|---|---|
| **1** | Les tests du §7.1 (5 bulletins) | tout le reste |
| **2** | Correction du `moisDePaie` dans le simulateur existant | l'ORTB |
| **3** | Ventilation de la part patronale (6,4 / 9 / risques / VPS) | la visibilité du trou |
| **4** | Champ taux de risques obligatoire + blocage | la justesse |
| **5** | `payroll_rule_choices` + interface des 4 règles | le choix |
| **6** | L'AMO (table, calcul, affichage) | la conformité |
| **7** | Le bouton « Appliquer » + confirmation chiffrée | la mise en production |

**Les étapes 1 à 4 sont faisables sans rien casser.** L'étape 5 change
l'interface. L'étape 7 est la seule qui touche à la paie réelle.

---

## 10. Définition de « terminé »

- [ ] Les 5 cas du §7.1 passent **au franc près**.
- [ ] Les 5 cas de bord du §7.2 passent, **y compris 60 001 en juin**.
- [ ] Les 3 cas d'équivalence du §7.3 affichent le bon écart.
- [ ] Le taux de risques vide **bloque** le calcul, sans valeur par défaut.
- [ ] L'AMO ne peut pas être désactivée.
- [ ] Chaque choix est enregistré avec **source, date, écart, auteur**.
- [ ] « Appliquer » ne modifie **aucun bulletin passé**.
- [ ] `npm test` : **3 740 tests passent**, plus les nouveaux.
- [ ] Aucun `console.log` de débogage laissé.

---

## 11. Contre-épreuve — ce que ce simulateur empêche

**Sans simulateur**, voici ce qui se produit aujourd'hui au Bénin, mesuré :

| Erreur | Coût |
|---|---|
| Taux de risques à 2,5 % (« la moyenne ») au lieu du taux réel | **jusqu'à 540 000 F/an** |
| Base ITS « brut − CNSS » au lieu du brut | **60 000 F/an** |
| ORTB oublié en mars | **1 000 F × effectif** |
| AMO non mise en place | **200 000 F par salarié** |

**Le simulateur ne rend pas ces erreurs impossibles. Il les rend
visibles — et c'est tout ce qu'on peut demander à un logiciel.**

---

*Fin de l'ordre de travail.*
