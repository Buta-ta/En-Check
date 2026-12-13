# Ajouter une règle de droit dans En-Check

**Public : les autres IA de développement. Lis ceci avant de toucher à
`src/data/pays/` ou à un calcul juridique.**

Ce document ne parle pas d'interface. Pour l'interface, c'est `AGENTS.md` :
couleurs, formes, charte. Ici, c'est le **droit** — et les règles sont plus
dures, parce qu'une erreur ne se voit pas à l'écran : elle se paie en
contentieux, deux ans plus tard.

---

## La règle qui commande toutes les autres

> **On ne répond jamais de mémoire sur un point de droit.**

Si tu ne peux pas citer l'article et l'endroit où tu l'as lu, tu écris
`INCONNU`, et tu dis ce qu'il faut fournir. Le produit est plein de
`INCONNU` — c'est un signe de santé, pas de faiblesse.

Trois questions à te poser avant chaque ligne :

1. **Quel texte ?** Sa référence exacte (numéro, date, article).
2. **L'as-tu LU ?** Pas « tout le monde le cite » — ouvert, lu, article par
   article. Sinon : `RESUME_SEULEMENT` ou `NON_LU`.
3. **Que ne dit-il PAS ?** Chaque fiche porte ses `ne_dit_pas`. C'est la
   moitié du travail.

---

## Les trois étages

```
src/lib/socleJuridique.js   ← COMMENT prouver. ZERO pays, ZERO article, ZERO chiffre.
src/data/pays/<pays>.js     ← QUOI déclarer, sous quelle forme, pour qui.
src/lib/<moteur>.js         ← l'usage : contrôler, calculer, déclarer.
```

`architecturePays.test.js` **vérifie la première ligne** : si tu écris un code
pays, un numéro de loi ou un montant dans le socle, la suite tombe au rouge.
Ce n'est pas un caprice : c'est ce qui garantit qu'un pays sans texte lu
(Congo) reste possible sans contaminer les autres.

---

## Recette : ajouter un domaine

### 1. L'inscrire au socle — **jamais l'oublier**

```js
// src/lib/socleJuridique.js
export const DOMAINES_OBLIGATION = Object.freeze([
  // ...
  'contrat_travail',   // ← et le commentaire qui dit POURQUOI il entre
])
```

Puis mettre à jour le compteur figé de `architecturePays.test.js`, **avec
l'histoire** : quel round, quel texte, quel trou du produit il comble.

> 🔴 **Faute réelle, round 187.** `paiement_salaire` a été ajouté à la fiche
> BJ sans être inscrit ici. Rien n'a cassé — et c'est ce qui rendait le défaut
> coûteux : `domainesManquants` ne le voyait pas, `comparerPays` l'ignorait,
> `couverturePays` annonçait « sur 13 domaines » pour une fiche qui en porte 15.
> **Un domaine hors socle ne s'ajoute pas : il disparaît des contrôles.**
> `domainesHorsSocle.test.js` interdit désormais que ça recommence.

### 2. Déclarer les sources, avant les obligations

Une obligation cite des **clés** de sources. Une clé qui ne résout rien est
signalée par `validerFichePays` : c'est une citation sans preuve.

```js
{
  cle: 'loi_2017_05',
  nature: NATURE.LOI,
  reference: 'Loi n° 2017-05 du 29 août 2017 fixant les conditions …',
  preuve: PREUVE.LU,            // ⚠️ LU = lu, pas « connu »
  url: 'https://…',             // l'URL où TU as lu, pas un moteur de recherche
  editeur: 'Assemblée nationale du Bénin (PDF officiel, texte natif)',
  lu: 'Les 64 articles, lus intégralement le 24/10/2026…',
  ne_dit_pas: ['…'],
}
```

**Hiérarchie des preuves :** `LU` > `LU_PARTIELLEMENT` > `RESUME_SEULEMENT` >
`NON_LU`. Seuls les deux premiers fondent une règle (`sourceFondeRegle`).

### 3. Écrire l'obligation, avec son état

```js
{
  cle: 'contrat_travail_bj',
  domaine: 'contrat_travail',
  libelle: 'Conclusion du contrat : forme, écrit, essai, temps partiel',
  etat: ETAT_PAYS.PLANCHER_LEGAL,
  sources: ['loi_2017_05', 'cct_2005'],
  forme: { type: FORME_DECLARATION.DOCUMENT_LIBRE, regles: [ … ] },
}
```

**L'état n'est pas décoratif — il décide si le produit a le droit de calculer :**

| État | Droit de calculer | À utiliser quand |
|---|---|---|
| `PROUVE` | oui | le texte fixe la valeur |
| `PLANCHER_LEGAL` | oui, **au plancher** | le texte fixe un minimum |
| `A_CONFIRMER` | **non** | le texte existe, la valeur est douteuse |
| `CONFLIT` | **non** | deux lectures s'opposent |
| `INCONNU` | **non** | rien n'a été lu |

> ⚠️ `PLANCHER_LEGAL` est le piège. 12 % de majoration (art. 147) est un
> **plancher** : une convention peut faire mieux, jamais moins. Un écran qui
> écrit « la loi exige 12 % » ment par omission. Il doit écrire « au moins
> 12 % ».

### 4. Dire ce que le texte ne tranche pas

Chaque règle peut porter un `consequence`, chaque obligation un
`non_fixe_par_la_loi`. Ce sont **les champs les plus utiles de la fiche**.

```js
non_fixe_par_la_loi: [{
  cle: 'heures_complementaires',
  libelle: 'Le régime des heures complémentaires',
  motif: "La loi 2017-05 fixe ce qu'est un temps partiel (art. 14) et qu'il "
       + 'est payé proportionnellement (art. 15) — elle ne dit RIEN du taux de '
       + 'majoration des heures faites au-delà du contrat.',
}]
```

Ce n'est pas de la décoration. C'est ce qui empêche la prochaine IA d'inventer
un taux « raisonnable » pour combler le trou.

### 5. Le pays qui ne sait rien doit quand même déclarer

`cg.js` déclare les **15 domaines**, tous `INCONNU`. Un domaine *omis* est un
défaut de fiche ; un domaine `INCONNU` est une information sur le droit
congolais. Si tu ajoutes un domaine au socle, **ajoute-le aussi au Congo**.

### 6. Écrire le moteur, jamais le chiffre

```
✅ src/lib/contratTravail.js  : lit reglesPays(), applique, explique
❌ src/services/payrollService.js : if (pays === 'BJ') { seuil = 40 }
```

La paie passe par `reglesPays()` / `baremeHebdomadaire()`. Elle ne cite jamais
un article — elle applique un barème déjà résolu, avec sa provenance.

---

## Les cinq pièges qui ont déjà coûté cher

1. **Recopier un chiffre d'un pays à l'autre.** Un « article 167 » de la RDC a
   été présenté comme le registre du personnel béninois (round 152). Vérifie
   toujours le pays du texte, pas seulement son numéro.
2. **Confondre CG et CD.** Congo-Brazzaville ≠ RDC. Leurs codes ont des
   articles homonymes.
3. **Citer un site de paie.** Les sites secondaires se contredisent : 12 % ou
   15 % de majoration, « semaine » ou « semaine ou jour ». Le texte tranche —
   et il dit 12 %.
4. **Prendre un plancher pour un tarif.** « Au moins 12 % » n'est pas
   « 12 % ».
5. **Traiter une donnée en base comme une règle.** `preferred_payment_day: 28`
   existait sans aucun contrôle ; `contract_type` aussi. Une donnée qu'on
   saisit et que rien ne confronte au droit est un mensonge en attente.

---

## Avant de proposer une fusion

```bash
npx vitest run src/lib/__tests__/architecturePays.test.js \
               src/services/__tests__/domainesHorsSocle.test.js
npx eslint src/data/pays/<pays>.js src/lib/<ton-moteur>.js
```

Et dans la description de la PR : **le texte, l'article, ce que tu as lu, ce
que tu n'as pas lu.** Une PR juridique sans source n'est pas relue.

---

## 6. Le socle versionné — quand le droit change sans qu'on touche au code

> Demande du fondateur (round 189) : « un socle solide + mise à jour du socle
> par un superadmin quand la loi évolue, SANS toucher au code ».

### Ce qui se versionne, et ce qui reste dans la fiche

| Nature | Où elle vit | Qui l'écrit |
|---|---|---|
| **Une valeur numérique** (`40`, `12`, `1/5`) | `encheck_socle_regles` — **datée, sourcée** | super-admin, par l'écran `/socle-juridique` |
| **Une absence** (« le code ne tranche pas le cumul nuit + majoration ») | `non_fixe_par_la_loi` de la fiche pays | **personne** : une absence se documente, elle ne se versionne pas |
| **Une nuance** (« la CCT n'a pas d'arrêté d'extension ») | `ne_dit_pas` / `portee` de la fiche | personne |
| **Un raisonnement** (« l'art. 9 renvoie à la convention ») | commentaire de la fiche | personne |

⚠️ **C'est la règle la plus importante de cette section.** Une phrase ne se met
pas dans une colonne `numeric`. Vouloir tout versionner obligerait à jeter la
partie qui explique — et c'est précisément cette partie qui évite la troisième
erreur juridique.

### Les quatre preuves, sans lesquelles rien ne s'écrit

1. la **valeur** (jamais zéro : zéro supprimerait le contrôle) ;
2. la **date d'effet** (depuis quand) ;
3. la **source** — enregistrée, **lue** (`NON_LU` refusé), du bon pays ;
4. le **motif** (10 caractères au moins).

Plus : l'**article** doit se nommer comme un article (`art. 147`).

### 🔴 Le piège que j'ai posé moi-même

J'ai voulu vérifier que l'article cité **apparaissait dans la référence** du
texte. Aucune référence réelle ne contient ses propres numéros d'articles :
le contrôle refusait **toutes** les règles béninoises. **Un garde-fou qui
refuse tout est une panne.**

Ce qui reste vérifiable, et ce qui ne l'est pas :

| Vérifié par la machine | Vérifié par un humain — obligatoirement |
|---|---|
| l'article est bien un article | que l'article **dit** ce qu'on prétend |
| la source existe et a été **lue** | que la lecture est complète |
| la source concerne **ce pays** | que le texte est toujours en vigueur |
| une date de lecture **ne recule pas** | — |

### 🔴 Deux autres pièges, tous deux déjà payés ailleurs

1. **La RLS ne donne pas le droit de lire.** Une politique dit *quelles lignes*
   sont visibles, pas *si* on peut interroger la table. Sans `grant select`,
   même un super-admin reçoit `permission denied`. C'est le 403 du 12/12/2026.
2. **Le banc de test doit avoir les droits de la production.** Des fonctions
   factices non `security definer` font échouer une politique pour une raison
   qui n'existe pas en base réelle.

### Comment on détecte que le code et la base ont divergé

`src/lib/socleVersionne.js` compare `bj.js` et la base, et rend **cinq états**.
Il ne corrige **jamais** :

| État | Ce qu'il faut faire |
|---|---|
| `identique` | rien |
| `code_seul` | la règle est dans le code, pas en base → l'enregistrer |
| `base_seule` | en base seulement → **décider** : ajout en base, ou suppression dans le code ? |
| `divergent` | un humain tranche, avec la source |
| **`unite_differente`** | ⚠️ **40 h/semaine ≠ 40 h/mois.** Même chiffre, sens différent — jamais « identique » |

### L'âge de la preuve

`ageDeLaPreuve(jours)` dit « relue il y a 4 mois » ou « non revérifiée depuis
1 an et 2 mois ». **Aucun concurrent n'affiche ce chiffre** : Silae a une équipe
légale, nous avons ce calcul. Rendre le doute visible vaut mieux que laisser
croire qu'une règle est fraîche.

⚠️ Une date de lecture **inconnue** n'est pas « zéro jour ». `null` ≠ `0`.

### Avant de proposer une fusion (lot socle)

```bash
npx vitest run src/services/__tests__/socleJuridiqueSql.test.js \
               src/lib/__tests__/socleVersionne.test.js
npx eslint src/pages/SocleJuridique.jsx src/services/socleJuridique.js \
           src/lib/socleVersionne.js
node scripts/charte-check.mjs   # aucun FAIL nouveau sur TES fichiers
```

Et dans la PR : **ce que tu n'as pas pu faire** (capture, accès base…) plutôt
qu'un silence.

---

## Où regarder

| Chemin | Contenu |
|---|---|
| `src/lib/socleJuridique.js` | le vocabulaire : `PREUVE`, `ETAT_PAYS`, `DOMAINES_OBLIGATION` |
| `src/data/pays/bj.js` | 16 sources, 15 domaines — la référence |
| `src/data/pays/cg.js` | 15 domaines `INCONNU` — le contre-exemple utile |
| `src/lib/conformiteTempsTravail.js` | `reglesPays`, `baremePays` |
| `src/lib/eligibilitePays.js` | qui est concerné par une obligation |
| `src/lib/moteurObligations.js` | échéances, gabarits, couverture |
| **`src/lib/socleVersionne.js`** | **compare le code et la base, ne corrige rien** |
| **`src/services/socleJuridique.js`** | **le traducteur des RPC du socle versionné** |
| **`src/pages/SocleJuridique.jsx`** | **l'écran super-admin (round 189)** |
| **`supabase/migrations/20261215090000_socle_juridique_versionne.sql`** | **les tables, les RPC, les quatre preuves** |
| **`src/lib/contratTravail.js`** | **qualifier, contrôler, convertir : `controlerContrat`, `seuilPourCeSalarie`, `categorieEssaiDepuisClassification`** |
| **`src/lib/echeancesContrat.js`** | **le terme du CDD et la fin d'essai, en quatre états (round 190)** |
| **`src/lib/constatHeuresComplementaires.js`** | **les heures complémentaires d'un temps partiel — comptées, jamais valorisées** |
| **`src/components/VerificationContrat.jsx`** | **vérifier la saisie, ne jamais générer de contrat** |
| **`src/pages/Contrat.jsx`** | **`/contrat/:id` et `/contrats` (round 190)** |
| **`supabase/migrations/20261216090000_essai_contrat_colonnes.sql`** | **la période d'essai, enfin enregistrable** |
| `docs/ARCHITECTURE-ET-BRANCHE-BENIN.md` | l'inventaire complet |
| `docs/RAPPORT-*.md` | ce qui a été fait, round par round |

---

## Le contrat, en un coup d'œil (round 190)

| Question | Où la réponse est calculée | Ce que le produit refuse de faire |
|---|---|---|
| Ce contrat est-il régulier ? | `contratTravail.controlerContrat` | le certifier : il ne lit pas le document signé |
| Cet essai tient-il dans la CCT ? | `contratTravail.controlerEssai` + `categorieEssaiDepuisClassification` | choisir une catégorie à votre place (un stagiaire reste « non vérifié ») |
| Ce salarié est-il à temps partiel ? | `contratTravail.qualifierTempsPartiel` | appliquer le seuil de 40 h à un contrat de 20 h |
| Combien d'heures complémentaires ? | `decompteHebdomadaire.tranchesContractuelles` | les **valoriser** : aucun texte national ne fixe leur taux |
| Quand tombe le terme ? | `echeancesContrat` | dire s'il faut renouveler, requalifier ou confirmer |

---

*Dernière mise à jour : round 190 (contrat vérifié), branche `arena/723c0479-en-check`.*
