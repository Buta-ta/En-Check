# Les heures complémentaires : deux questions, pas une

**Réponse à la question du 24 octobre 2026 :**
« Sur tes exemples 10 % et 15 %, s'agit-il de la même chose que la règle béninoise
des majorations ? »

**Réponse courte : non. Et ma proposition de les réécrire en 12 %/35 % était fausse.**

---

## 1. Ce que dit la fiche Bénin, à la lettre

Deux textes, deux objets, qui ne se recouvrent pas :

| | **Heures supplémentaires** | **Heures complémentaires** |
| --- | --- | --- |
| Texte | loi 98-004, **art. 147** | **arrêté 469/2004, art. 5** |
| Concerne | tout salarié au-delà de **40 h/semaine** | **temps partiel**, entre son contrat et 40 h |
| Majorations | **12 %** (41e-48e) · **35 %** (> 48e) · 50 % dimanche/férié · 50 % nuit · 100 % nuit dim./férié | **AUCUNE** |
| Ce que la loi fait du prix | elle le **fixe** (un plancher) | elle ne le fixe **pas** |

La fiche est explicite sur le second (`src/data/pays/bj.js`, `ne_dit_pas`) :

> « Il ne fixe AUCUN taux de majoration des heures complémentaires. Il plafonne leur
> nombre, il ne dit pas ce qu'elles valent. Le taux relève de la convention collective
> de branche — c'est un paramètre d'ENTREPRISE, jamais une règle nationale. »

---

## 2. Pourquoi 12 %/35 % ne peuvent PAS remplacer 10 %/15 % dans mes exemples

Mes exemples portaient sur des **heures complémentaires** (le taux qui change au fil
du temps, la semaine qui traverse un avenant). Or **12 % et 35 % ne sont pas des taux
d'heures complémentaires** : ce sont les majorations des heures **supplémentaires**.

Les substituer aurait produit une démonstration **plus fausse** que l'originale :

- les nombres auraient eu l'air d'avoir une source (l'article 147) ;
- cette source aurait traité d'un **autre objet** ;
- un lecteur aurait conclu qu'un taux d'heures complémentaires est fixé par la loi —
  exactement ce que la fiche dit faux, et exactement la règle fictive que le principe
  interdit.

**Une source réelle appliquée au mauvais objet est plus dangereuse qu'un exemple
avoué**, parce qu'elle ne se signale pas.

---

## 3. Ce qu'il faut faire de ces exemples — la décision

**Les garder avec leurs nombres, et les étiqueter « exemple arithmétique ».**

Raison : le mécanisme démontré (une semaine qui change de taux quand l'historique en
change) est **vrai quelle que soit la valeur**. La documentation n'a pas besoin d'un
taux béninois pour être juste ; elle a besoin de dire que ce n'est pas un taux.

**Ce qui est interdit, et qui est le vrai danger :** un exemple à 10 % présenté dans
une colonne intitulée « Convention » ou « Avenant », sans mention. C'est ce que
faisaient mes rapports 193 et 194, et c'est à corriger.

**⚠️ Et il ne faut PAS mettre un taux béninois à la place d'un taux d'heures
complémentaires dans l'écran par défaut.** Le produit a déjà tranché : sans taux saisi,
`validerTauxComplementaires` refuse (`REFUS_TAUX.AUCUN`) et
`valoriserSemaineParSemaine` **ne verse rien** en le disant. C'est le bon comportement :
les heures sont **comptées** et **non valorisées**. Inventer un défaut, même « réaliste »,
serait la faute que tout le reste protège.

---

## 4. Ce qui vient d'être livré (A + C)

Migration `20261218000002_marche5_article_facultatif_et_origine.sql` + validateur JS.

| Ce qui change | Nature `convention` | Nature `entreprise` |
| --- | --- | --- |
| Article cité | **obligatoire**, numéroté | facultatif (s'il est fourni, il doit nommer un article) |
| Source lue | **obligatoire** (LU / LU_PARTIELLEMENT) | facultative ; `NON_LU` interdit |
| Référence de source | **obligatoire** | facultative |
| Motif (10 car. min.) | facultatif | **obligatoire** |
| Date d'effet | **obligatoire** | **obligatoire** |

Et la colonne `origine` (partie C), avec sa garde en base :

```sql
-- L'origine est une trace de MARCHÉ, jamais un fondement de droit.
origine is null
or (nature = 'entreprise'
    and source_nature not in ('LOI','DECRET','ARRETE','CONVENTION','SUPRANATIONAL'))
```

**Trois erreurs ont été trouvées par les tests pendant ce lot, et méritent d'être
connues** — elles se reproduiront si on ne les nomme pas :

1. **Assouplir une contrainte ne suffit pas** si la colonne reste `NOT NULL`. Le
   `NOT NULL` refuse la valeur **avant** que la contrainte ne soit évaluée. C'est
   arrivé deux fois (`source_nature`, puis `article_cite`).
2. **`else true` dans une contrainte conditionnelle ouvre une porte.** Sous nature
   `entreprise`, « voir la convention » passait côté SQL et était refusé côté JS —
   le défaut du round 191, revenu par l'autre bout.
3. **Rejouer une migration n'est pas la rejouer seule.** Après la 195, la fonction
   `encheck_taux_hc_ecrire` a deux surcharges (`11` et `12` paramètres) dont les
   premières sont identiques : Postgres refuse alors de l'appeler. La 191 supprime
   désormais **toutes** les surcharges par une boucle sur `pg_proc`, pas seulement la
   sienne.

---

## 5. La correction des rapports 193 et 194 — **pas encore faite**

Les deux rapports contiennent des exemples à 10 % et 15 % dans des tableaux qui
ressemblent à des citations de convention. **Ils doivent être réécrits avec la mention
« exemple arithmétique — aucun taux d'heures complémentaires n'est fixé par la loi
béninoise ».**

Ce n'est pas fait dans ce lot : il touche deux documents déjà publiés en commentaire
de PR, et il faut que la nouvelle version soit juste, pas seulement prudente.
