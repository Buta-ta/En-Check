# Audit des sources béninoises — round 172

**Date** : 24 octobre 2026 · **Branche** : `arena/c90b9158-en-check` · **Commit de départ** : `d12a972`

## Ce que cet audit cherche

Chaque source déclarée `LU` dans `src/data/pays/bj.js` est ouverte, et on vérifie
trois choses :

1. **le document existe** à l'URL donnée ;
2. **il contient ce qu'on lui fait dire** — c'est-à-dire les articles listés dans
   le champ `lu` ;
3. **la référence citée correspond au document servi** — un texte peut exister,
   être bon, et ne pas être celui qu'on nomme.

Un audit précédent (round 171) a montré pourquoi ces trois contrôles sont
nécessaires : le PDF du ministère cité comme portant « les articles 1 à 180 »
s'arrête à l'article 132.

---

## Tableau de synthèse

| Source | Déclarée | Constat du round 172 | Verdict |
|---|---|---|---|
| `code_travail` | LU | Les art. 141-152 sont bien dans le PDF anssfd.bj. **Mais l'URL principale était le PDF du ministère, qui s'arrête à l'art. 132.** | **CORRIGÉ** |
| `decret_98_368` | LU | URL = fiche NATLEX 78886, **partagée avec deux autres textes**. Le décret est publié par le SGG. | **CORRIGÉ** |
| `bulletin_paie_2003` | LU | Même URL NATLEX 78886 que le décret 98-368. Contenu non vérifié. | **À REFAIRE** |
| `arrete_travaux_interdits_2000` | LU | Même URL NATLEX 78886. Contenu non vérifié. | **À REFAIRE** |
| `taux_cnss` | LU | 9 % / 1-4 % / 10 % dont 6,4 et 3,6 : **exact, vérifié le 24/10/2026**. Divergence interne CNSS sur la liste nominative. | **CONFIRMÉ** |
| `cnss_listes_nominatives` | LU | Le format A-M est **exact**. Mais la page exige l'envoi **mensuel**, alors que la page recouvrement dit **trimestriel**. | **CONFIRMÉ + CONTRADICTION** |
| `loi_2017_05` | LU | PDF officiel de l'Assemblée nationale, 64 articles. Cohérent avec la lecture de l'art. 39. | **CONFIRMÉ** |
| `aupsrve_2023` | LU | Le texte est lu dans une **reproduction** (LexCI), pas au Journal officiel — c'est déjà déclaré honnêtement dans la fiche. | **CONFIRMÉ, niveau déclaré** |
| `aupcap_2015` | LU | Fac-similé du JO reproduit par un tiers. Déclaré comme tel. | **CONFIRMÉ, niveau déclaré** |
| `decret_2020_454_syndicats` | LU | Lu dans un PDF déposé par le fondateur. Le fichier portait un autre nom (arrêté 2020-024) — déjà documenté. | **CONFIRMÉ** |
| `code_securite_sociale` | LU_PARTIELLEMENT | Déjà partiel. L'art. 24 renvoie à un décret de taux introuvable. | **INCHANGÉ** |
| `cct_2005` | LU_PARTIELLEMENT | Art. 50, 63, 66. Pas d'arrêté d'extension trouvé. | **INCHANGÉ** |

---

## Constat n°1 — une URL pour trois textes

`bulletin_paie_2003`, `decret_98_368` et `arrete_travaux_interdits_2000`
pointaient tous les trois vers :

```
https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78886
```

Une fiche NATLEX décrit **un** texte. Trois textes différents ne peuvent pas
être sourcés par une seule fiche : au moins deux des trois références étaient
fausses. C'est exactement le défaut trouvé au round 171 sur le PDF du ministère,
mais à trois exemplaires.

**Correction faite** : `decret_98_368` pointe désormais vers
`https://sgg.gouv.bj/doc/decret-1998-368/`, où le Secrétariat général du
Gouvernement publie « Décret N° 1998-368 du 04 septembre 1998 — Fixant les
heures d'équivalence dans les entreprises régies par le Code du travail ».

**Reste à faire** : trouver les URLs propres de l'arrêté 155/2003 (bulletin de
paie) et de l'arrêté 132/2000 (travaux interdits). Tant que ce n'est pas fait,
leur `LU` n'est pas soutenable.

---

## Constat n°2 — la CNSS se contredit sur la fréquence

| Page CNSS | Ce qu'elle dit |
|---|---|
| **Les listes nominatives** | « les employeurs sont invités à envoyer **mensuellement** à carriere@cnss.bj la liste nominative » |
| **Procédure de recouvrement** | « une liste nominative du personnel à fournir **trimestriellement** » |
| **Déclaration et paiement** | mensuel ≥ 20 salariés, trimestriel en dessous (déjà noté dans la fiche) |

Deux pages du même site officiel, deux fréquences. La fiche le signalait déjà
pour le délai de paiement ; la contradiction est plus large que ça — elle porte
aussi sur la **périodicité de la liste nominative**.

**Ce que ça change pour le produit** : un contrôle qui dirait « liste
nominative manquante ce mois-ci » pourrait être faux pour un employeur
trimestriel. Le produit ne doit pas produire cette alerte tant que le point
n'est pas tranché.

---

## Constat n°3 — ce qui tient

Quatre sources ont été rouvertes et disent bien ce qu'on leur fait dire :

- **`taux_cnss`** — 9 % prestations familiales, 1 à 4 % risques
  professionnels, 10 % pension dont 6,4 employeur et 3,6 salarié. Exact.
- **`cnss_listes_nominatives`** — 5 colonnes d'en-tête (A-E), puis 13 colonnes
  par travailleur (A-M), avec la ligne de contrôle « somme des lignes = masse
  salariale ». Exact.
- **`loi_2017_05`** — l'article 39 redit bien 40 h/semaine et 8 h/jour.
- **`decret_98_368`** — le décret existe bien et porte sur les heures
  d'équivalence.

---

## Constat n°4 — l'article 145 proratise le contingent

Trouvé en lisant le code du travail en entier pour trancher l'article 147 :

> « Pour les salariés employés à durée déterminée une partie de l'année
> seulement, ce nombre est réduit **proportionnellement** à leur temps de
> présence dans l'entreprise. »

Un CDD de six mois a **120 heures** de contingent, pas 240. La fiche ne porte
pas cette règle. Elle est signalée dans `ne_dit_pas`, pas encore implémentée.

---

## Ce qui reste ouvert

1. **Deux sources sans URL valide** — arrêté 155/2003 et arrêté 132/2000.
2. **La fréquence de la liste nominative** — mensuelle ou trimestrielle ?
3. **Le décret de taux de cotisation** (art. 24 de la loi 98-019) — introuvable,
   et c'est lui qui a l'autorité, pas la page de la CNSS.
4. **Le prorata du contingent** — règle connue, non implémentée.

---

## Ce que cet audit dit du niveau de preuve

Sur 12 sources déclarées lues, **2 étaient mal sourcées** (même URL partagée à
trois), **1 pointait un document qui ne contenait pas les articles annoncés**
(corrigé au round 171), **1 contredit une autre page du même organisme**.

Le niveau « LU » ne veut pas dire « vérifié ». Il veut dire « quelqu'un a lu
quelque chose à cette adresse ». La différence entre les deux est exactement ce
que cet audit mesure.
