# Rapport — round 188 : le contrat de travail entre dans la fiche

**Date** : 24 octobre 2026
**Branche** : `arena/fedaac3a-en-check`
**Sources** : loi n° 2017-05 du 29 août 2017 (**64 articles lus intégralement**),
Convention collective générale du travail du 30 décembre 2005 (**articles 7 à 10
lus**).

---

## 1. La question posée, et la réponse courte

> « Que dit la loi pour les entreprises béninoises, et que disent les
> conventions ? »

**La loi et la convention ne répondent pas à la même question.**

| | Loi 2017-05 | CCT 2005 |
|---|---|---|
| Ce qu'elle dit | **QUOI** : les formes de contrat, ce qui doit être écrit, ce que vaut un verbal | **COMBIEN** : les durées d'essai |
| Sur l'essai | art. 9 : aucune durée — « compte tenu de la technicité et des usages de la profession » | art. 9 : 15 jours / 1 mois / 3 mois |
| Preuve | `LU` — 64 articles | `LU_PARTIELLEMENT` — art. 7 à 10 |

C'est la raison pour laquelle la fiche **cite la CCT sur chaque durée d'essai**,
et jamais la loi. Un produit qui écrit « la loi exige 3 mois d'essai » se trompe
de source.

---

## 2. Ce que dit la loi 2017-05 — les articles qui comptent

| Article | Ce qu'il fixe |
|---|---|
| **6** | Le contrat est un accord de volonté ; **verbal valable**, preuve par tout moyen |
| **7** | Tout contrat, CDD ou CDI, **peut** être soumis à un essai ; l'essai est rémunéré |
| **8** | L'essai doit être **expressément prévu par écrit** dans une clause |
| **9** | La durée de l'essai **n'est pas fixée par la loi** |
| **10** | L'essai peut cesser à tout moment, **sans préavis ni indemnité** |
| **11** | CDI : terme non fixé, temps plein **ou** temps partiel |
| **12** | CDD : **écrit** obligatoire, terme certain ou événement |
| **13** | CDD **renouvelable indéfiniment** ; préavis dès le 4ᵉ terme |
| **14** | Temps partiel : **inférieur d'un cinquième au moins** ; écrit + 4 mentions |
| **15** | Rémunération proportionnelle, mêmes droits qu'un temps plein |
| **16** | Travailleur étranger : renvoi à un **décret non lu** |
| **17-21** | Intérim : **double contrat** ; l'intérimaire **ne relève pas de l'effectif** |
| **24** | Modification du contrat : **8 jours francs** de réflexion |
| **26** | Fusion, vente, succession : **les contrats subsistent** |

### Trois règles contre-intuitives, qui cassent les réflexes

**1. Un contrat verbal est valable — et vaut CDI.**
Loi art. 6 + CCT art. 7. Le produit ne doit **jamais** traiter « pas de contrat
écrit » comme une irrégularité : c'est un CDI sans écrit.

**2. Un CDD se renouvelle indéfiniment.**
Art. 13. Beaucoup de logiciels convertissent en CDI au bout de N renouvellements
« pour protéger l'employeur ». **Ce n'est pas une règle béninoise.** Ce que la
loi prévoit, c'est un préavis et une indemnité de fin de collaboration dès le
4ᵉ terme non renouvelé.

**3. Un temps partiel, ce n'est pas « moins de 40 h ».**
Art. 14 : « inférieure d'un **cinquième au moins** » → **32 h ou moins** sur une
base de 40 h. Un contrat de 39 h n'est donc **pas** un temps partiel, et le
seuil de 40 h continue de s'y appliquer.

---

## 3. Ce que dit la CCT 2005 — les durées d'essai

| Catégorie | Durée | Renouvellement |
|---|---|---|
| Occasionnel, saisonnier, temporaire | **15 jours** | — |
| Agent d'exécution (manœuvre, employé, ouvrier) | **1 mois** | CDI : **1 fois** |
| Agent de maîtrise, cadre, assimilé | **3 mois** | CDD : **jamais** |

> ⚠️ La CCT **n'a aucun arrêté d'extension retrouvé** (déjà écrit dans la fiche,
> source `cct_2005`, champ `ne_dit_pas`). Elle s'applique aux entreprises dont
> l'organisation patronale est signataire. Une entreprise non signataire n'est
> pas dans la même situation — et le produit doit le dire.

Autres règles conventionnelles lues : préavis = durée de l'essai (art. 31),
sanctions disciplinaires graduées (art. 17), obligation d'affichage des emplois
vacants (art. 8).

---

## 4. Ce qui a été codé

### 4.1 Le domaine `contrat_travail` (15ᵉ du socle)

`src/lib/socleJuridique.js` — un domaine de plus, et le compteur figé de
`architecturePays.test.js` passe à 15 **avec son histoire**.

### 4.2 L'obligation béninoise — `src/data/pays/bj.js`

`contrat_travail_bj`, `PLANCHER_LEGAL`, sources `loi_2017_05` + `cct_2005`.

**16 règles** : forme, écriture obligatoire, trois durées d'essai,
renouvellement, rupture d'essai, seuil et mentions du temps partiel, égalité de
traitement, définitions CDI/CDD, renouvellement, indemnité de fin, délai de
réflexion de 8 jours, maintien en cas de fusion.

**4 choses que la fiche déclare ne pas trancher** :

| Manque | Pourquoi il est écrit |
|---|---|
| **heures complémentaires** | la loi dit ce qu'est un temps partiel, **pas** le taux de majoration des heures en plus |
| durée légale de l'essai | la loi ne la fixe pas ; les chiffres viennent de la CCT, sans arrêté d'extension |
| apprentissage | l'écrit est imposé, mais le régime n'a pas été lu |
| travailleur étranger | renvoi à un décret non lu |

### 4.3 Le module — `src/lib/contratTravail.js`

- `qualifierTypeDeContrat` — dont **Freelance et Stage ne sont pas des contrats
  de travail** (art. 6 : pas de lien de subordination) et **Intérim est un
  double contrat**, hors effectif de l'utilisatrice ;
- `qualifierTempsPartiel` — le seuil à 32 h, avec la durée légale du pays en
  paramètre (jamais 40 écrit en dur) ;
- `controlerEssai` — les trois durées, le renouvellement interdit en CDD ;
- `controlerContrat` — les manques et alertes, dont l'alerte
  **`a_calculer`** sur les heures complémentaires ;
- `seuilPourCeSalarie` — **`null`** pour un temps partiel, pas 40.

### 4.4 Le Congo

`cg.js` déclare `contrat_travail` en `INCONNU`, comme les autres. Aucun texte
congolais n'a été lu — et ça se voit.

---

## 5. Le lien avec la question du seuil de 8 h

> « On fait comment si une entreprise veut changer ce seuil de 8H ? »

**Elle ne peut pas — et c'est le contrat qui répond, pas un réglage.**

Le 8 h est la durée légale journalière (40 h ÷ 5, art. 142). Ce qui change d'un
salarié à l'autre, c'est la **durée contractuelle** :

| Durée contractuelle | Régime | Seuil heures sup |
|---|---|---|
| 32 h ou moins | temps partiel (art. 14) | **aucun** — heures complémentaires |
| 33 h à 40 h | temps plein | 40 h |
| 40 h | temps plein | 40 h |

Un salarié à 20 h/semaine ne produit pas d'heures supplémentaires à 20 h : il
produit des **heures complémentaires**, dont la fiche ne connaît pas le taux. Le
produit ne les paie pas — il les **compte** et le **dit**.

---

## 6. Documentation pour les autres IA

| Document | Où |
|---|---|
| **Comment ajouter une règle de droit** | `docs/DEVELOPPEMENT-DROIT-ET-FICHES-PAYS.md` |
| L'architecture et les composants BJ | `docs/ARCHITECTURE-ET-BRANCHE-BENIN.md` |
| Le point d'entrée des agents | `AGENTS.md` — un tableau « deux chantiers, deux guides » y renvoie |

Les deux documents sont aussi dans **Google Drive**, dossier
`benin / Architecture & documentation pour les IA dev`.

Les cinq pièges documentés, tous déjà payés : recopier un chiffre d'un pays à
l'autre, confondre CG et CD, citer un site de paie, prendre un plancher pour un
tarif, et **traiter une donnée en base comme une règle** — les trois derniers
rounds n'ont été que ça.

---

## 7. Vérifications

| Contrôle | Résultat |
|---|---|
| suite complète | **voir CI** |
| lint `bj.js` / `cg.js` / `contratTravail.js` | 0 erreur |
| nouveaux tests | **47** (32 module + 15 fiche) |
| `domainesHorsSocle` | ✅ 15 domaines, aucun orphelin |

---

## 8. Ce qui reste à faire — l'écran

L'écran du contrat **n'est pas fait**. Ce round livre la donnée juridique et le
moteur ; l'écran demande des décisions de charte (fiche de page, `identite/`) que
je ne prends pas seul.

Ce qu'il devra montrer, quand il sera fait :

1. **le type de contrat**, avec l'avertissement pour Freelance et Stage ;
2. **la durée contractuelle**, et le verdict temps partiel / temps plein ;
3. **l'essai** : dates, catégorie, renouvellement — et le refus en CDD ;
4. **l'échéance** du CDD, avec le préavis du 4ᵉ terme ;
5. **l'alerte heures complémentaires**, avec la mention « non calculé » ;
6. **la source de chaque chiffre** — CCT ou loi, jamais confondues.

---

*Aucune donnée de production modifiée. Aucune migration nécessaire : le
`contract_type` existait déjà en base.*
