# Rapport 194 — La semaine à cheval, le détail des semaines, et les trois chantiers de l'audit

**Branche** `arena/723c0479-en-check` · **Base** round 193 (`968104f`)
**Suite** 433 fichiers · 6 160 tests verts · `vite build` OK

---

## Ce qui a été demandé

Trois chantiers, puis une explication :

1. **Semaine à cheval sur deux dates d'effet** — elle vivait sous le taux de son lundi.
2. **Détail des semaines sur l'aperçu de paie** — les `tranches` existaient dans les
   données, elles ne s'affichaient pas.
3. **R1-fin, R2, R7 (audit algo)** — non commencés.

---

## 1. La semaine à cheval : le grain passe de la semaine au jour

### Ce qui n'allait pas, dit simplement

Les heures complémentaires se décomptent **à la semaine** (arrêté 469/2004, art. 5).
Une semaine vit donc sous **un seul** taux. Au round 193, ce taux était celui de son
**lundi**.

Le défaut : un avenant qui prend effet **le mercredi** ne régissait les heures qu'à
partir du **lundi suivant**. Les heures faites du mercredi au vendredi — sous un
texte déjà en vigueur — étaient payées à l'ancien taux.

### Ce qui a été fait

`src/lib/repartitionComplementaires.js` répond à une question que personne ne
posait : **quels jours portent les heures complémentaires ?**

La réponse n'est **pas** un prorata. « 5 h sur 25 h, donc 20 % de chaque journée »
donnerait 0,6 h le lundi et 1,2 h le vendredi — des fractions d'heure que personne
n'a travaillées. On compte **chronologiquement** : les heures d'un jour ne
deviennent complémentaires qu'une fois le contrat de la semaine couvert.

```
Semaine de 25 h, 5 h/jour, contrat 20 h
  lundi → jeudi : 20 h, toutes contractuelles
  vendredi      :  5 h, TOUTES complémentaires
```

Puis `valoriserSemaineParSemaine` accepte désormais `jours` par semaine et cherche
le taux **à la date du jour**, non plus à celle du lundi. Sans `jours`, le
comportement du round 193 est conservé, intact — un appelant qui n'a que le total
n'est pas cassé, il est simplement moins précis.

### L'exemple chiffré, avec deux taux dans le même mois

> ⚠️ **EXEMPLE ARITHMÉTIQUE — AUCUN DE CES TAUX N'EST FIXÉ PAR LA LOI BÉNINOISE.**
> Les 10 %, 15 % et 20 % ci-dessous ne viennent d'aucun texte. Ils montrent qu'un taux
> qui change au milieu du mois — ou d'une semaine — produit plusieurs lignes au lieu
> d'une seule. Ce qui est démontré est le **mécanisme**, pas les nombres.
>
> **Pourquoi pas 12 % / 35 % (les vrais taux béninois) ?** Parce que ce sont les
> majorations des heures **supplémentaires** (art. 147) : un **autre objet**. Les
> substituer aurait donné à ces nombres l'air d'avoir une source, et cette source
> aurait traité d'autre chose. Une erreur plus grave qu'un exemple avoué — voir
> `docs/HEURES-COMPLEMENTAIRES-DEUX-OBJETS-DEUX-QUESTIONS.md`.

Mars 2026, 2 h complémentaires par semaine (lundis 2, 9, 16, 23), taux horaire 1 000 F.
La convention (fictive) passe de **10 % à 20 % le 16 mars**.

| | Heures | Calcul | Montant |
|---|---|---|---|
| Avant (round 193) | 8 h | 8 × 1 200 = 9 600 | **9 600 F**, 1 ligne |
| Après (round 194) | 4 h + 4 h | 4 × 1 100 = 4 400 · 4 × 1 200 = 4 800 | **9 200 F**, 2 lignes |

Et le cas que le round 193 ratait :

```
Semaine du 16 mars, 5 h/jour, contrat 20 h, avenant (fictif) à 15 % au MERCREDI 18
  les 5 h complémentaires tombent le VENDREDI 20
  round 193 : taux du lundi 16 (10 %) → 5 500 F
  round 194 : taux du vendredi 20 (15 %) → 5 750 F
```

**Le mur légal arrête la tranche.** Une semaine de 50 h pour un contrat de 20 h
donne 20 h complémentaires (20 → 40) et **10 h supplémentaires** (40 → 50), rendues
à part. Les compter toutes en complémentaires les paierait au taux conventionnel
au lieu du taux légal des heures sup — un écart de paie silencieux.

**Ce qui n'est PAS fait, et pourquoi.** Le découpage au jour exige des heures **par
jour**. La base les fournit désormais (`joursPourLegal` → `semainesPayables`), mais
un appelant qui ne transmettrait qu'un total retombe sur le grain hebdomadaire. Ce
n'est pas un oubli : inventer une répartition à partir d'un total serait fabriquer
des heures que personne n'a faites.

**Une durée contractuelle inconnue ne suppose rien.** Ni temps plein (cela nierait
les heures dues), ni « tout est complémentaire » (cela paierait trop). Les journées
sont rendues telles quelles, `contratConnu: false`, et le constat le dit.

---

## 2. Le détail des semaines sur l'aperçu de paie

`DetailSemainesComplementaires.jsx` déplie la ligne de bulletin :

```
4 h × 1 100 F/h = 4 400 F
  Art. 5 · en vigueur depuis le 01/01/2026 · Convention 2026
  Semaines du 02/03/2026, du 09/03/2026
4 h × 1 200 F/h = 4 800 F
  Art. 5 · en vigueur depuis le 16/03/2026 · Avenant mars
  Semaines du 16/03/2026, du 23/03/2026
─────────────────────────────────
Total 8 h                            9 200 F
```

Trois règles tenues par des tests :

- **Le total affiché est celui du bulletin**, pas une somme recalculée. Un test
  fournit volontairement des tranches à 9 200 et un total à 9 100 : l'encart doit
  afficher **9 100**. Le bulletin fait foi ; l'écran ne devient jamais une seconde
  source de vérité.
- **Les heures refusées sont dites, pas effacées.** Des heures dues sans taux
  établi s'affichent en encart orangé avec leur motif. Les taire les ferait
  disparaître du salaire sans trace.
- **Rien à afficher, rien à l'écran.** Pas de cadre vide sur chaque bulletin.

---

## 3. R1-fin — la page Signaux, en lecture seule

`src/pages/Signaux.jsx` + `src/services/signauxService.js` + route `/signaux` +
entrée de menu.

L'audit le disait sans détour : *« le moteur d'anticipation est une bouteille à la
mer. Il tourne toutes les cinq minutes et personne ne lit jamais ce qu'il produit. »*
La page ouvre la bouteille. Elle **ne la remplit pas** : aucun détecteur n'est
appelable depuis le navigateur (ils sont `SECURITY DEFINER` et révoqués pour
`authenticated`), et un test lit la source du service pour vérifier qu'aucun
`insert`, `update`, `radar_detect` ou `radar_run_all` n'y figure.

**La décision de conception qui compte : une erreur de lecture n'est jamais
présentée comme « aucun signal ».** Une liste vide se lit comme une bonne nouvelle.
Le service rend `ok: false` et un motif, et l'écran affiche un encart d'alerte. Le
cas « zéro signal » dit autre chose : *« les détecteurs n'ont rien signalé — cela
ne certifie pas que tout va bien »*, et rappelle que le détecteur de site muet
n'existe pas.

**Le budget d'attention est affiché comme provisoire.** D4 n'est pas tranchée ; trois
alertes par mois est une valeur de travail, pas une décision. Elle est marquée
`statut: 'provisoire'` dans le `data` de chaque signal **et** dans un bandeau de la
page. Masquer ce fait serait présenter une décision non prise comme un acquis.

---

## 4. R2 — les sept détecteurs

`supabase/migrations/20261218000001_radar_sept_detecteurs.sql`, éprouvée sur un
**Postgres réel** (PGlite) : 28 tests, dont un test de **non-déclenchement** par
détecteur.

| Détecteur | Règle | Ce qu'il refuse de dire |
|---|---|---|
| `repos_insuffisant` | 12 jours consécutifs | une série de 11 jours, un congé validé, une semaine de 6 jours |
| `plafond_hebdomadaire` | > 48 h sur la semaine civile | 45 h ; une entrée sans sortie ne compte pas comme 15 h |
| `borne_muette` | accès expiré depuis > 26 h | une borne révoquée volontairement |
| `salarie_silencieux` | 8 jours sans badge, sans absence | un salarié qui n'a **jamais** pointé (problème d'embauche), un nouveau |
| `double_badge` | 2 badges à ≤ 4 s | 10 s d'écart ; entrée + sortie du même salarié |
| `echeance_paie` | J-3 du 10, bulletins manquants | une entreprise sans salarié actif ; tous bulletins prêts |

**Le septième, « site muet », n'est pas livré — et c'est dit à l'endroit où il
aurait dû être écrit.** L'audit le décrit sur « `attendances` + `geofence` ». Vérifié
dans ce dépôt : **aucune table `sites`, aucune colonne `site_id`, aucune table
`geofence`**. Rien ne rattache un pointage à un lieu. Écrire ce détecteur
supposerait ce rattachement et produirait des signaux sans preuve. Un test fige
l'absence de fonction `radar_detect_site%` et la présence de la note explicative
dans la migration.

**Chaque signal porte sa limite de preuve.** `borne_muette` dit que la base ne
relie aucun pointage à une borne ; `double_badge` dit que deux badges rapprochés
ne prouvent pas une fraude. C'est la règle « toute alerte montre sa preuve »
poussée jusqu'à sa conséquence : une preuve qui ne dit pas ce qu'elle ne prouve
pas n'est pas une preuve, c'est une autorité.

**Le dédoublonnage tient** : dix passages du même détecteur produisent un seul
signal, grâce à l'index partiel sur les signaux ouverts.

---

## 5. R7 (audit algo) — l'insight passe du descriptif au prescriptif

`src/lib/insightPrescriptif.js`, branché dans `DashboardKenteAnalytics.jsx`.

**Avant** : *« Le pic d'arrivées se situe vers 8 h : 62 % des pointages tombent le
matin. »* — vrai, calculé, et inutile. On referme l'écran en sachant ce qu'on
savait déjà.

**Après** : *« 3 salariés sans badge aujourd'hui » · « 1 borne hors service » ·
« échéance de paie dans 6 jours »*, chacune cliquable vers son écran.

Trois décisions, chacune tenue par un test :

1. **L'ordre est celui de l'irréversibilité** : salarié sans badge → borne muette →
   échéance → heures à valider. Le fait en train de se perdre passe avant celui qui
   a une date.
2. **Une donnée absente ne devient jamais un zéro.** `Number(null) === 0` : sans
   garde-fou, « 0 salarié sans badge » s'afficherait alors que rien n'a été lu — un
   zéro rassurant et faux. Le test qui a attrapé ce défaut est dans le fichier.
3. **L'échéance ne parle que si elle approche** (J-10 max). « Échéance dans 27
   jours » n'est pas une prescription, c'est du bruit qui apprend à ignorer la ligne.

Quand rien de prescriptif n'est disponible, l'insight **descriptif reste** : un
vide se lirait comme une panne.

---

## Ce qui reste ouvert, et qui doit rester dit

- **D4 (budget d'attention)** n'est pas tranchée. Le chiffre de trois alertes par
  mois est appliqué, marqué provisoire partout où il apparaît.
- **R1-complet** (pont vers la cloche, feedback `useful`/`noise`) n'est pas commencé,
  volontairement : régler le volume d'un appareil dont on ne sait pas encore à qui
  il parle n'aide personne.
- **Le détecteur « site muet »** attend une colonne de rattachement des pointages à
  un lieu.
- **Les canaux fantômes** (`telegram`, `whatsapp`, `sms`) sont toujours déclarés en
  base sans expéditeur. R2 ne livre que des détecteurs, pas des canaux.
