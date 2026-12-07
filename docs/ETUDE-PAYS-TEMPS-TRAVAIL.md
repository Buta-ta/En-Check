# Étude — Les 22 pays de la page « paie » et leurs règles de temps de travail

**Date :** 24/10/2026 · **Branche :** `arena/e05b609a-en-check`

**Objet.** En-Check facture la paie dans 22 pays. Le calcul des heures
supplémentaires, aujourd'hui, applique **les mêmes valeurs à tout le monde**
(48 h, 15 %, 20 %). Cette étude recense, pays par pays, ce que la loi impose
réellement, ce qui est vérifié, et **ce qui reste à faire vérifier**.

---

## 0. La règle de méthode

**Aucune valeur n'entre en production sans sa source.**

Trois états seulement, et ils sont écrits en clair :

| État | Signification |
|---|---|
| ✅ **VÉRIFIÉ** | texte de loi ou de convention cité, article nommé |
| 🟠 **À CONFIRMER** | une source secondaire donne la valeur, le texte intégral n'a pas été lu |
| 🔴 **INCONNU** | aucune valeur fiable trouvée — **rien ne sera inventé** |

**Une quatrième mention existe, et elle compte autant :**

| Mention | Signification |
|---|---|
| ⚠️ **CONFLIT** | deux sources se contredisent. **Il faut trancher avant de coder.** |

---

## 1. La liste exacte — source : notre base

Lue dans `public.countries_payroll_config` (22 lignes, `is_active = true`).
**C'est cette liste qui fait foi**, pas une liste recopiée à la main.

| # | Code | Pays | Devise | Barème | Cotisations | Source en base | Vérifié le |
|---|---|---|---|---|---|---|---|
| 1 | BEN | Bénin | XOF | 6 | 2 | ❌ **aucune** | ❌ jamais |
| 2 | BFA | Burkina Faso | XOF | 6 | 3 | 🟡 cnssbf.org | 06/10/2026 |
| 3 | CMR | Cameroun | XAF | 4 | 4 | ❌ **aucune** | ❌ jamais |
| 4 | CPV | Cap-Vert | CVE | **0** | 1 | 🔴 afrotools | 06/10/2026 |
| 5 | CAF | Centrafrique | XAF | **0** | 3 | CNSS RCA | 06/10/2026 |
| 6 | COG | Congo-Brazzaville | XAF | 5 | 6 | CNSS Congo + CAMU | 06/10/2026 |
| 7 | CIV | Côte d'Ivoire | XOF | 6 | 2 | ❌ **aucune** | ❌ jamais |
| 8 | FRA | France | EUR | **0** | 16 | 🟢 Urssaf / BPI | 06/10/2026 |
| 9 | GAB | Gabon | XAF | 8 | 2 | CNSS Gabon + CNAMGS | 06/10/2026 |
| 10 | GMB | Gambie | GMD | 6 | 2 | 🟡 sites privés | 06/10/2026 |
| 11 | GHA | Ghana | GHS | 7 | 1 | 🟡 sites privés | 06/10/2026 |
| 12 | GIN | Guinée | GNF | **0** | 4 | 🟡 cnss.gov.gn | 06/10/2026 |
| 13 | GNQ | Guinée équatoriale | XAF | **0** | 2 | PwC + CIPRES | 06/10/2026 |
| 14 | GNB | Guinée-Bissau | XOF | 9 | 1 | 🟡 sites privés | 06/10/2026 |
| 15 | MLI | Mali | XOF | **0** | 5 | 🟡 rsu.gouv.ml | 06/10/2026 |
| 16 | NER | Niger | XOF | **0** | 4 | 🟡 cleiss.fr | 06/10/2026 |
| 17 | NGA | Nigéria | NGN | **0** | 4 | 🔴 Nigeria Tax Act 2025 | 06/10/2026 |
| 18 | COD | RD Congo | CDF | 4 | 3 | ❌ **aucune** | ❌ jamais |
| 19 | SEN | Sénégal | XOF | 7 | 4 | ❌ **aucune** | ❌ jamais |
| 20 | SLE | Sierra Leone | SLE | 5 | 2 | 🟡 sites privés | 06/10/2026 |
| 21 | TCD | Tchad | XAF | **0** | 3 | 🟢 CIPRES | 06/10/2026 |
| 22 | TGO | Togo | XOF | **0** | 2 | 🟢 afrotools + lqdd | 06/10/2026 |

### Ce que ce tableau dit déjà, sans une ligne de code

| Constat | Nombre |
|---|---|
| Pays **sans aucune source** enregistrée | **5** (Bénin, Cameroun, Côte d'Ivoire, RD Congo, Sénégal) |
| Pays **jamais vérifiés** | **5** (les mêmes) |
| Pays **sans barème fiscal** | **10** |
| Pays dont le barème est **daté d'avant 2026** | **4** |
| Pays **sans date d'effet** | **18** |

> ✅ **CONTRÔLE DU 24/10/2026 — le « 11 pays sans barème » annoncé en revue est
> FAUX ; le chiffre exact est 10.** Vérifié par une requête d'agrégat sur les 22
> lignes actives, et non par lecture de tableau :
>
> ```sql
> select count(*) filter (
>          where jsonb_array_length(coalesce(default_tax_brackets,'[]'::jsonb)) = 0
>        ) as zero_bareme
>   from public.countries_payroll_config where is_active;
> -- → 10
> ```
>
> **Les 10 pays :** CAF · CPV · FRA · GIN · GNQ · MLI · NER · NGA · TCD · TGO.
>
> Le Togo était bien le pays oublié dans ma première version (j'avais écrit 10 en
> oubliant de le compter explicitement) — mais le total reste **10**, car mon
> tableau initial en comptait 9 autres. Le compte se fait sur la base, jamais de
> mémoire.
>
> ⚠️ **Un barème à zéro n'est PAS un impôt à zéro.** Zéro tranche *renseignée*
> ne signifie pas zéro impôt : cela peut vouloir dire « barème non saisi ». La
> revue fiscale de ces 10 pays est un chantier **distinct** de celui du temps de
> travail, et il ne doit pas être traité par la même personne au même moment.

⚠️ **Les 5 pays sans source sont ceux où nos clients réels sont établis**
(Bénin : EN-NOUS · Sénégal : Épicerie du Port, Tech Senegal · Cameroun : ENTREPRISE TEST ANNONCES · Congo : Pharmacie Blanche Gomes).
**Le Congo, lui, a une source. Le Cameroun non.**

---

## 2. Le tableau de référence — règles de temps de travail

### 2.1 Légende des colonnes

- **Semaine légale** : la durée au-delà de laquelle une heure est supplémentaire.
- **Tranche 1 / Tranche 2** : les paliers de majoration (% du taux horaire).
- **Nuit** : les heures considérées comme nocturnes et leur majoration.
- **Plafonds** : ce que la loi interdit de dépasser.

### 2.2 Les pays où la donnée est documentée

> ⚠️ **CORRECTION DU 24/10/2026 — APRÈS REVUE PAR L'IA FISCALISTE.**
> Cette colonne « État » disait `VÉRIFIÉ` pour le Bénin, le Sénégal, le Togo et
> la France. **C'était faux, et le mot était trop fort.** Je n'avais lu que des
> sources **secondaires** (fiches de sites RH). La revue les a toutes ramenées à
> `A_CONFIRMER` — **aucune valeur ci-dessous n'est utilisable en paie réelle.**
>
> Ce qui a réellement changé sur le fond :
> - **Bénin** : le **+35 %** ne doit pas être présenté comme le taux du Code du
>   travail (voir conflit n°2 bis) ; les 240 h ne sont **pas** un plafond absolu.
> - **Côte d'Ivoire** : le décret **96-203 est abrogé** ; le contingent passe de
>   75 h à **120 h/an**.
> - Les **quatre** pays ci-dessous restent des **pistes**, pas des règles.

| Pays | Semaine légale | Tranche 1 | Tranche 2 | Dim / férié (jour) | Nuit | Plafonds | État |
|---|---|---|---|---|---|---|---|
| **Bénin** | **40 h** | **+12 %** (41ᵉ–48ᵉ) | **+35 % ou +30 %** ⚠️ | +50 % | 21 h–5 h : **+50 %** ; férié **+100 %** | 60 h/sem, 12 h/jour, 240 h/an ⚠️ | 🟠 **A_CONFIRMER** |
| **Sénégal** | **40 h** | **+15 %** (41ᵉ–48ᵉ) | **+40 %** (>48ᵉ) | +60 % | +60 % ; férié **+100 %** | contingent **500 h/an** | 🟠 **A_CONFIRMER** |
| **Côte d'Ivoire** | **40 h** | **+15 %** (41ᵉ–46ᵉ) | **+50 %** (>46ᵉ) | +75 % | **+75 %** ; nuit+férié +100 % | 15 h/sem, 3 h/jour, **120 h/an** | 🟠 **A_CONFIRMER** |
| **Togo** | **40 h** | **+20 %** (41ᵉ–48ᵉ) | **+40 %** (>48ᵉ) | +65 % | 22 h–5 h : **+65 %** ; férié +100 % | **20 h/sem** max | 🟠 **A_CONFIRMER** |
| **Cameroun** | **40 h** | **+20 %** (41ᵉ–48ᵉ) | **+30 %** (49ᵉ–56ᵉ), puis **+40 %** | +40 % | 22 h–6 h : **+50 %** | 60 h/sem, 10 h/jour | 🟠 **A_CONFIRMER** |
| **France** | **35 h** | **+25 %** (36ᵉ–43ᵉ) | **+50 %** (44ᵉ et +) | — | — | contingent **220 h/an**, plancher **10 %** | 🟠 **A_CONFIRMER** |
| **Congo-Brazzaville** | **40 h** | **+30 %** (6 premières h) | **+60 %** (au-delà) | +100 % (repos hebdo) | — | — | 🟠 **A_CONFIRMER** |
| **RD Congo** | **45 h** | **+30 %** (6 premières h) | **+60 %** | +100 % (repos hebdo) | — | **5 h/sem** sur autorisation | 🟠 **A_CONFIRMER** |

**Bilan : 0 pays `VERIFIE`, 8 pays `A_CONFIRMER`, 14 pays `INCONNU`.**

C'est exactement le résultat de la revue : *« feu vert pour le modèle de règles
versionnées et les tests de simulation ; pas de feu vert pour charger ces taux en
paie réelle. »* Le code suit cette phrase à la lettre (`src/lib/reglesPays.js`).

### 2.3 Les pays où la donnée manque

**14 pays sur 22** — et non 11, chiffre faux corrigé le 24/10/2026 (22 − 8 = 14 ;
les noms, eux, étaient justes). Aucune valeur ne sera écrite pour eux tant qu'une source n'existe pas :

Burkina Faso · Cap-Vert · Centrafrique · Gabon · Gambie · Ghana · Guinée ·
Guinée équatoriale · Guinée-Bissau · Mali · Niger · Nigéria · Sierra Leone · Tchad

**Pour ceux-là, le comportement du logiciel doit être : « je ne sais pas », pas
« valeur par défaut ».** Une valeur inventée se retrouve sur une fiche de paie.

---

## 3. ⚠️ Les conflits à trancher avant de coder

### Conflit n°1 — Côte d'Ivoire : ⚠️ LE DÉCRET DE 1996 EST ABROGÉ

> 🔴 **CORRECTION MAJEURE DU 24/10/2026.** Mon étude citait le décret **96-203 du
> 7 mars 1996**. Ce texte **n'est plus en vigueur** : il a été **abrogé par
> l'article 36 du décret n° 2024-898 du 16 octobre 2024**, applicable depuis le
> **7 février 2025**.

| Texte | Statut | Règle |
|---|---|---|
| **Décret n° 96-203 du 7 mars 1996** | ❌ **ABROGÉ** | +15 % (41ᵉ–46ᵉ), puis +50 % ; contingent **75 h/an** |
| **Décret n° 2024-898 du 16 octobre 2024** | ✅ **EN VIGUEUR** | +15 % (41ᵉ–46ᵉ), puis **+50 % au-delà de la 46ᵉ** ; 75 % nuit, 75 % dimanche/férié de jour, **100 % nuit + férié** ; **15 h/sem**, **3 h/jour** ; contingent **120 h/an** |

**Ce qui ne change pas :** les taux de majoration (identiques).
**Ce qui change :** le **contingent annuel passe de 75 h à 120 h**, et le décret
distingue désormais **non agricole (40 h)** et **agricole (48 h, plafond 2 400 h/an)**.

**Écart de 35 points entre la 47ᵉ et la 48ᵉ heure — toujours d'actualité.**
La question n'est plus « quel décret ? » mais « la convention peut-elle basculer à
48 h ? ». **Réponse du fiscaliste : non, si cela paie les 47ᵉ et 48ᵉ heures sous
le minimum réglementaire.** Le code retient donc **46 h** et le fige par un test
(`reglesTempsTravail.test.js` → « les 47e et 48e heures restent payées au palier
de 46 h »).

### Conflit n°1 bis — Bénin : les +35 % ne sont pas (sûrement) dans le Code

> 🔴 **CORRECTION DU 24/10/2026.** J'ai présenté le **+35 %** comme le taux du
> Code du travail. **C'est au mieux imprécis, au pire faux.**

| Source | Au-delà de la 48ᵉ heure |
|---|---|
| **Loi 98-004, art. 147** (PDF du ministère du Travail) | **+35 %** |
| **La Nation** (relecture du même article) | **+30 %** |
| **Convention collective générale, art. 66** | **+35 %** |

**Deux problèmes distincts :**
1. **30 ou 35 ?** Deux lectures du **même article** divergent.
2. **Légal ou conventionnel ?** Le +35 % pourrait relever de la **convention
   collective**, qui ne s'applique pas à tous les employeurs.

**Conséquence :** le Bénin est **`CONFLIT`**, pas `A_CONFIRMER`. Le code conserve
les **trois lectures** dans `variantes` — aucune n'est effacée, aucune n'est
choisie. **Il faut deux niveaux de règle (légal + conventionnel), pas un taux
national unique.**

### Conflit n°2 — Bénin : 60 h ou 48 h de plafond hebdomadaire ?

| Texte | Plafond |
|---|---|
| **Loi 98-004, art. 146** | **60 h/semaine** et 12 h/jour |
| Une fiche pratique en ligne (africapaierh) | **48 h/semaine** et **10 h/jour** |

⚠️ **L'article 146 est le texte légal. La fiche pratique se trompe probablement.**
Mais **c'est exactement le genre d'écart qui coûte cher en inspection du travail.**
**À confirmer sur le texte officiel du Journal officiel.**

> 🔴 **CORRECTION DU 24/10/2026 — les 240 h ne sont PAS un plafond absolu.**
> J'avais rangé les **240 h/an** dans la colonne « Plafonds ». **C'est faux.**
> L'article 145 subordonne le travail au-delà de 240 h à une **autorisation
> préalable de l'inspecteur du travail**. Ce n'est donc pas « interdit », c'est
> « autorisation requise ».
>
> **Ce que ça change dans le code :** le champ s'appelle
> `contingent_annuel_h`, et il porte `contingent_est_un_plafond: false` avec
> `autorisation_requise: true`. Un test le fige. Présenter ce chiffre comme une
> limite absolue aurait fait **bloquer à tort** une entreprise autorisée.

### Conflit n°3 — les pays de la zone CIPRES

Les taux CIPRES sont **des minima de coordination**, pas les taux nationaux.
Un pays peut avoir une convention collective **plus favorable**. **La source
nationale doit primer** sur le document CIPRES.

---

## 4. Les liens pour l'IA fiscaliste

### 4.1 Sources primaires — à ouvrir en premier

| Pays | Texte | Lien |
|---|---|---|
| **Bénin** | Code du travail, loi 98-004 du 27/01/1998 (texte intégral PDF) | https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf |
| **Bénin** | Durée du travail et heures supplémentaires — commentaire article par article | https://lanation.bj/droits-et-devoirs/duree-de-travail-heures-supplementaires-modulation-les-obligations-de-lemployeur-et-du-travailleur |
| **Bénin** | Reprise commentée du Code du travail | https://africapaierh.com/juridique/duree-du-travail-en-republique-du-benin/ |
| **Sénégal** | Fiche 2026 avec renvois article par article | https://africapaierh.com/juridique/senegal/heures-supplementaires/ |
| **Cameroun** | Fiche 2026 (valeurs marquées « à confirmer » par la source elle-même) | https://africapaierh.com/juridique/cameroun/heures-supplementaires/ |
| **Togo** | Fiche 2026 | https://africapaierh.com/juridique/togo/heures-supplementaires/ |
| **Togo** | Analyse de la convention collective (art. 36) | https://www.lqdd.org/heures-supplementaires-au-togo-que-dit-la-loi-existe-t-il-des-exceptions/ |
| **Côte d'Ivoire** | ⚠️ **Décret n° 2024-898 du 16/10/2024** — texte en vigueur (PDF, AfricanLII) | https://agp.africanlii.org/fr/akn/ci/act/decree/2024/898/fra@2025-03-21/source.pdf |
| **Côte d'Ivoire** | ❌ **Décret n° 96-203 du 07/03/1996** — **ABROGÉ** (art. 36 du précédent). Ne plus citer comme règle | https://agp.africanlii.org/fr/akn/ci/act/decree/1996/203/fra@2023-07-18/source.pdf |
| **Côte d'Ivoire** | Code du travail 2015-532 (loi) | https://socium.link/ressources/articles/code-du-travail-cote-divoire |
| **France** | Légifrance — section « Durée légale et heures supplémentaires » (L3121-27 à L3121-40) | https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000006189631/ |
| **France** | Légifrance — chapitre complet | https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000006178002/ |
| **RD Congo** | NATLEX (OIT) — arrêté 68/11 sur la rémunération des heures sup | https://www.oit.org/dyn/natlex/natlex4.detail?p_lang=fr&p_isn=40904&p_count=96150&p_classification=13&p_classcount=2839 |

### 4.2 Base de référence internationale

| Source | Usage | Lien |
|---|---|---|
| **OIT — NATLEX** (base officielle de l'Organisation internationale du travail) | **Point d'entrée pour chaque pays.** Rechercher par pays + « durée du travail » | http://ilo.org/dyn/natlex/natlex4.listResults?p_lang=fr&p_count=98894&p_classification=13.01&p_classcount=2083&p_show_abstract=N&p_pagelength=100 |
| **CIPRES** — traité et conventions | Coordination de la sécurité sociale, 17–18 États membres | https://www.thinktankcraps.fr/la-conference-interamericaine-de-la-prevoyance-sociale-cipres/ |
| **Tableau comparatif heures sup Afrique** (source secondaire, non officielle) | Vue d'ensemble rapide — **ne remplace aucun texte** | https://africa-hr.com/blog/overtime-laws-in-africa/ |

### 4.3 ⚠️ Ce que ces liens ne prouvent pas

**`africapaierh.com`, `africa-hr.com`, `lqdd.org` et `socium.link` sont des
sources secondaires.** Elles citent leurs articles, ce qui est bon signe, mais
**elles ne font pas foi**. Le seul texte qui fait foi est **le Journal officiel
du pays** ou **le site du ministère du Travail**.

**La démarche correcte pour chaque pays :**
1. lire la source secondaire (rapide, donne la piste) ;
2. ouvrir **NATLEX** et retrouver le texte primaire ;
3. confirmer **chaque valeur** sur le texte primaire ;
4. noter **la date de la dernière modification** du texte ;
5. écrire la valeur **avec son article**.

---

## 5. Ce que l'IA fiscaliste doit rendre

Un tableau, une ligne par pays, ces colonnes :

| Colonne | Contenu attendu |
|---|---|
| `pays` | code 3 lettres (BEN, SEN…) |
| `semaine_legale_h` | ex. `40` |
| `majoration_1_pct` | ex. `12` |
| `majoration_1_jusqu_a_h` | ex. `48` |
| `majoration_2_pct` | ex. `35` |
| `majoration_2_au_dela_h` | ex. `48` |
| `dimanche_ferie_pct` | ex. `50` |
| `nuit_debut_h` | ex. `21` |
| `nuit_fin_h` | ex. `5` |
| `nuit_pct` | ex. `50` |
| `plafond_jour_h` | ex. `12` |
| `plafond_semaine_h` | ex. `60` |
| `plafond_annuel_h` | ex. `240` |
| `pause_non_payee_min` | durée de pause légale non payée |
| `contingent_autorisation` | ce qui exige l'accord de l'inspection |
| `source_url` | **lien du texte primaire** |
| `source_article` | ex. `loi 98-004 art. 147` |
| `date_du_texte` | dernière modification du texte |
| `etat` | `VERIFIE` / `A_CONFIRMER` / `CONFLIT` / `INCONNU` |
| `commentaire` | conflits, dérogations, conventions collectives |

**Une ligne `INCONNU` est une réponse acceptable.**
**Une ligne inventée ne l'est pas.**

---

## 6. ⚠️ Un bug trouvé en chemin — les codes pays

Vos entreprises sont enregistrées en **3 lettres** : `BEN`, `SEN`, `CMR`, `COG`.

Les modèles de **jours fériés** sont indexés en **2 lettres** : `BJ`.

```
modeleFeries('BEN')  →  null
modeleFeries('BJ')   →  Bénin ✅
```

**Conséquence :** le modèle de fériés béninois existe, il est complet, et
**aucune entreprise ne peut l'atteindre**. Les jours fériés du Bénin ne sont
jamais proposés automatiquement.

Et **un seul pays a un modèle : le Bénin.** Les 21 autres n'en ont aucun.

**Ce n'est pas un problème de données : c'est un problème de convention.**
Il faut **une seule normalisation**, et elle doit être décidée une fois.

> ✅ **TRANCHÉ PAR LE FONDATEUR LE 24/10/2026 : le Bénin s'écrit `BJ`.**
> Le standard retenu est **ISO 3166-1 alpha-2** (deux lettres), parce que c'est
> déjà celui de **toutes les données réelles** :
>
> | Table | Code Bénin | Lignes |
> |---|---|---|
> | `public_holidays` | `BJ` | 11 |
> | `connection_logs` | `BJ` | 161 |
> | `landing_page_visits` | `BJ` | 210 |
> | `enterprises` | `BEN` → **`BJ`** | 1 |
> | `countries_payroll_config` | `BEN` → **`BJ`** | 1 |
>
> **Migration :** `supabase/migrations/20261206000001_pays_code_bj_deux_lettres.sql`.
> **Traducteur :** `src/services/paysCodes.js` (accepte encore `BEN` en lecture,
> rend toujours `BJ`). **Aucune clé étrangère** ne reliait ces tables : la
> réécriture ne peut pas produire d'orphelin.
>
> ⚠️ **Une correction à ma propre étude :** ces deux phrases disaient « aucun
> pays à trois lettres n'existe dans le code » et « c'est un problème de
> données ». **Vérification faite : c'était bien un problème de données, pas de
> code** — `grep -rn "'BEN'" src/` rend **0** hors tests. Le code n'a jamais
> imposé trois lettres ; la base contenait deux conventions.

---

## 7. Ce que je recommande, dans cet ordre

| # | Étape | Coût | Risque | État |
|---|---|---|---|---|
| 1 | **Normaliser les codes pays** → **2 lettres** (décision fondateur) | petit | aucun | ✅ **FAIT** |
| 2 | **Créer l'étage « pays » dans la cascade** — sans aucune valeur | moyen | aucun | ✅ **FAIT** (`reglesPays.js`) |
| 3 | **Refuser explicitement** un pays non `VERIFIE` (message + blocage) | petit | aucun | ✅ **FAIT** (le refus est la seule issue) |
| 4 | **Faire remplir la fiche par l'IA fiscaliste**, pays par pays | — | — | ⏳ **en attente** (fiche BEN ci-dessous) |
| 5 | **Charger le Bénin** — ✅ puis 🟠 (`CONFLIT`) | petit | faible | ⏸️ **bloqué** : le taux n'est pas tranché |
| 6 | **Charger les pays validés, un par un**, avec mesure avant/après | moyen | **moyen** | ⏸️ **bloqué** : 0 pays validé |

**La règle : un pays entre en production quand sa ligne est `VERIFIE`, jamais avant.**
**Aujourd'hui : 0 pays `VERIFIE`. Donc 0 pays chargé. C'est exact, pas un retard.**

> ⚠️ **Écart avec l'étape 4 de ma version précédente.** J'écrivais « charger le
> Bénin, seule donnée déjà vérifiée ». **La revue a invalidé cette prémisse :** le
> Bénin est `A_CONFIRMER` sur le seuil et le contingent, et **`CONFLIT` sur le
> taux au-delà de 48 h**. Rien à charger.

---

## 7 bis. 📋 La fiche à signer : BEN — temps plein non agricole

**C'est le premier livrable que la revue demande.** Elle doit être signée
**avant** toute mise en paie réelle. Le code porte déjà toutes ces cases vides
(`src/lib/reglesPays.js`) : il suffit de les remplir.

### A. Régime légal

| Champ | Valeur proposée | Source | Signé ? |
|---|---|---|---|
| Semaine légale | 40 h | Loi 98-004 | ☐ |
| Palier 1 — jusqu'à | 48 h | — | ☐ |
| Palier 1 — majoration | **12 %** | art. 147 | ☐ |
| Palier 2 — au-delà de 48 h | **30 % ou 35 % ?** | ⚠️ **conflit** | ☐ |
| Dimanche (jour) | **?** | non établi | ☐ |
| Jour férié (jour) | 100 % | — | ☐ |
| Nuit (plage) | 21 h – 5 h | — | ☐ |
| Nuit — majoration | 50 % | — | ☐ |
| **Nuit + férié (croisement)** | **?** | **non établi** | ☐ |
| Règle de cumul | **?** | **non établi** | ☐ |
| Plafond journalier | 12 h | art. 146 | ☐ |
| Plafond hebdomadaire | 60 h | art. 146 | ☐ |
| Seuil d'autorisation annuelle | 240 h *(pas un plafond — art. 145)* | art. 145 | ☐ |

### B. Régime conventionnel

| Champ | Valeur proposée | Source | Signé ? |
|---|---|---|---|
| Convention applicable | Convention collective générale | — | ☐ |
| **Champ d'application** (qui est couvert ?) | **?** | **à vérifier** | ☐ |
| Premier palier | **?** | **non établi** | ☐ |
| Au-delà de 48 h | 35 % | art. 66 | ☐ |
| Date d'effet | **?** | **inconnue** | ☐ |

### C. Les cas de recette exigés par la revue

Chaque cas doit produire un **montant attendu**, pas seulement « le code
reproduit le taux saisi ».

| # | Cas | Montant attendu | Signé ? |
|---|---|---|---|
| 1 | Semaine de **48 h** (régime légal) | 8 h × 12 % | ☐ |
| 2 | Semaine de **50 h** (passage de la 48ᵉ) | 8 h × 12 % + 2 h × taux palier 2 | ☐ |
| 3 | **Vacation traversant minuit** (21 h → 2 h) | part nuit / part jour | ☐ |
| 4 | **Dimanche de nuit** | croisement nuit × dimanche | ☐ |
| 5 | **Férié de nuit** | croisement nuit × férié | ☐ |
| 6 | Dépassement du **contingent de 240 h** | alerte, **aucune heure retirée** | ☐ |
| 7 | Semaine de 48 h en **régime conventionnel** | 8 h × 35 % *(si applicable)* | ☐ |

**Tant que ces cases ne sont pas cochées, `peutFinaliserBulletin({ pays: 'BJ' })`
renvoie `false`** — et c'est testé.

---

## 8. Ce que cette étude ne dit pas

- **Elle ne remplace pas un avis juridique.** Les valeurs sont des **pistes sourcées**, pas des certitudes.
- **Elle ne couvre pas les conventions collectives de branche.** Au Sénégal comme en France, une convention peut être **plus favorable** que le code. Le logiciel doit permettre de la saisir.
- **Elle ne couvre pas les dérogations** (travaux urgents, modulation, équivalences).
- **Elle ne dit rien du calcul de la paie** (impôts, cotisations) — seulement du **temps de travail**.

---

*Document produit le 24/10/2026. Toute valeur sans source est refusée par principe.*
