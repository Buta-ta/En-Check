# Chantier 1 — `calculation_mode` n'est plus décoratif

**Décision du fondateur (24/10/2026)** : « je choisis le décompte semaine ».
**Round 175** · branche `arena/c90b9158-en-check`

---

## Ce qui a été fait

### 1. Un module de décompte légal

`src/lib/decompteHebdomadaire.js` — nouveau, 4 fonctions, **16 tests**.

| Fonction | Rôle |
|---|---|
| `baremeHebdomadaire(reglesHS)` | Lit le barème dans la **fiche pays** (12 % puis 35 % pour BJ). Sans règles, rend un repli **étiqueté `defaut_produit`**. |
| `tranchesLegales(heures, bareme)` | Découpe une semaine en tranches 41ᵉ-48ᵉ / au-delà. **N'émet pas de tranche à zéro heure.** |
| `controlerSemaines({jours, bareme})` | Regroupe par semaine **lundi → dimanche**, y compris à cheval sur deux mois. |
| `etatContingent({...})` | Article 145 : 240 h, **proratisé** pour un CDD (6 mois → 120 h). |

### 2. Le branchement sur le moteur

`hoursCalculator.js` :
- `construireSemaine()` accepte `reglesPaysHS` ;
- la sortie porte un nouveau champ **`constat_legal`** ;
- l'appelant passe `reglesPays(enterpriseCfg.pays, DOMAINE_HS)` — le barème vient de la **fiche pays**, pas des réglages.

`src/services/__tests__/constatLegalBranche.test.js` — nouveau, **5 tests** : ils vérifient le **branchement**, pas la règle.

### 3. Ce que la sortie montre désormais

```js
constat_legal: {
  source: 'pays',              // ou 'defaut_produit'
  article: 'art. 147',
  seuilHebdo: 40,
  tauxPalier1: 12,
  tauxPalier2: 35,
  totalHeuresSupp: 10,
  totalPalier1: 8,
  totalPalier2: 2,
  semaines: [{ lundi, heuresTravaillees, heuresSupp, palier1, palier2, tauxParTranche }],
}
```

---

## Ce que ce chantier NE fait PAS — et c'est volontaire

**Il ne change aucun bulletin.**

Le champ `constat_legal` est un **constat**, affiché à côté des heures payées. Le
`supplementaires` existant (calcul au jour) reste la source du payé.

C'est l'étape 2 de la recommandation de `docs/AVANTAGES-DECOMPTE-SEMAINE-vs-JOUR.md` §5 :
rendre l'écart **visible** avant qu'il ne devienne **payé**.

### Ce qu'il reste pour basculer le payé

| Étape | Fichier | Effort |
|---|---|---|
| Faire lire `constat_legal` par la paie | `payrollService.js` (~l. 956) | ~40 lignes |
| Décider de la **date d'effet** | — | **décision du fondateur** |
| Supprimer le chemin jour | `featureService.calculateOvertimeForEmployeeDay` | risque : 15 fichiers de tests autour |

⚠️ **La date d'effet n'est toujours pas tranchée.** Trois options restent
ouvertes : paie en cours, mois prochain, reprise sur l'année. Tant qu'elle
n'est pas fixée, basculer le payé créerait des bulletins rétroactifs que
personne n'a demandés.

---

## Les quatre cas, vus par la semaine

| Cas | Jour (payé aujourd'hui) | Semaine (loi) |
|---|---|---|
| 6 × 7 h 30 = 45 h | 0 h | **5 h** à 12 % |
| 4 × 10 h = 40 h | 8 h | **0 h** |
| 5 × 10 h = 50 h | 10 h, toutes à 12 % | **8 h à 12 % + 2 h à 35 %** |
| 5 × 9 h = 45 h | 5 h | 5 h |

Les quatre sont des **tests** (`decompteHebdomadaire.test.js`), pas des exemples.

---

## Vérification

- Suite complète : **348 fichiers, 5027 tests, 0 échec**.
- `eslint` sur les fichiers neufs : **0 erreur**.
- Sur `hoursCalculator.js` : 5 erreurs préexistantes (`no-unused-vars`), **non
  introduites par ce round** — vérifié par `git stash`.
