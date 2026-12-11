# Rapport 183 — Les heures sup qui mentaient

**Date** : 24 octobre 2026 · **Commit** : `46f0dd8` (PR #552 → `a6149ec`) · **Suite** : 371 fichiers / 5236 tests / 0 échec

---

## Ce que l'écran montrait

Sur les données réelles d'En-Nous, décembre 2026 :

| Employé | Heures travaillées | Heures supplémentaires |
|---|---|---|
| Hippo BIYOKILA | 25 h 34 min 13 s | **25 h 34 min 13 s** |
| Emma BAYLE | 13 h 53 min 35 s | **13 h 53 min 35 s** |

Deux colonnes identiques. Ce n'était pas un arrondi : l'écran affichait la même mesure deux fois.

## Défaut 1 — le seuil valait zéro

Dans `employee_schedules`, les deux salariés avaient :

| Employé | horaires perso | jours | début | fin |
|---|---|---|---|---|
| Hippo BIYOKILA | **activé** | lun-mar-mer | **vide** | **vide** |
| Emma BAYLE | **activé** | lundi | **vide** | **vide** |

Le calcul faisait `fin − début = 0 − 0 = 0` minute, et rendait un seuil de **0 seconde**.

Or `heures sup = travaillé − seuil`. Avec un seuil nul, **toute** heure travaillée devient supplémentaire. Les deux colonnes ne pouvaient pas différer.

Conséquence absurde visible dans le détail : la journée du **mardi 8** d'Hippo (3 h 56) et celle du **mercredi 9** d'Emma (1 h 25) — deux journées **courtes** — étaient comptées 100 % en heures supplémentaires.

Le réglage de l'entreprise, lui, était correct et ignoré : 8 h/jour, 10 h pour le palier, 12 % puis 35 %.

### La correction

Un planning personnalisé sans début **ou** sans fin refuse de calculer. Le refus porte sa cause et **les champs fautifs** :

```
refus: { code: 'horaires_incomplets',
         motif: 'Horaires personnalisés incomplets : il manque l'heure de début…',
         champs: ['custom_start_time', 'custom_end_time'] }
```

Le refus remonte jusqu'à l'écran, qui **garde le jour visible** et affiche le motif avant les chiffres.

⚠️ **Pourquoi pas un repli sur 8 h.** `daily_threshold = 8` existait et un repli silencieux aurait « marché ». Mais il aurait majoré des heures sur un seuil que personne n'a choisi pour *ce* salarié. Un chiffre plausible et faux est plus dangereux qu'un refus : il ne se voit pas.

## Défaut 2 — la journée du 10/12 qui n'existait pas

Hippo avait pointé :

- entrée **10/12 à 07:51** (heure du Bénin)
- sortie **11/12 à 00:44**

Soit **16 h 53** de travail. L'écran ne l'affichait pas du tout — ni à zéro, ni en erreur : **absente**.

Deux causes empilées, et il fallait les deux :

1. **l'appariement exigeait que l'entrée et la sortie portent la date examinée.** Une sortie à 00:44 porte la date du lendemain : elle ne pouvait jamais refermer l'entrée de la veille.
2. **un plafond codé en dur à 16 h** (`hours <= 16`). Même bien appariée, la journée aurait encore été rejetée.

Emma, elle, s'affichait — mais pour une autre raison : sa sortie à 00:44:57 était lue comme tombant encore le **10** en UTC. Un pur artefact de fuseau.

### La correction

La sortie appartient à la journée qui l'a vue **entrer**, dans une fenêtre de **18 h**.

- assez pour une vraie journée longue (17 h passe) ;
- trop courte pour qu'une entrée oubliée avale la suivante (42 h écartées) ;
- une entrée jamais refermée ne produit toujours **aucune** heure.

## Défaut 3 — l'écran ne comptait pas comme la loi

Tout l'écran calcule **au jour** (`calculation_mode = 'daily'`, seuil 8 h). La décision du 24/10/2026 est le décompte **à la semaine**, et c'est ce que paie le bulletin (art. 147 : 12 % de la 41e à la 48e heure, 35 % au-delà).

Sur la semaine d'Emma :

| Jour | Travaillé |
|---|---|
| mer. 9 | 1 h 25 |
| jeu. 10 | 12 h 27 |
| **Semaine** | **13 h 53** |

- au jour (seuil 8 h) : **4 h 27** d'heures sup ;
- à la semaine (seuil 40 h) : **0 h**.

Les deux chiffres sont justes dans leur logique. Ce qui était faux, c'est d'en montrer un sans dire lequel avait autorité.

### La correction

Un encart **« Décompte hebdomadaire (la règle appliquée en paie) »** affiche, semaine par semaine, le travail et les heures supplémentaires au sens de l'article 147, avec l'écart entre les deux lectures et la phrase qui tranche : « c'est la lecture hebdomadaire qui est payée ».

⚠️ Le journalier **n'est pas effacé**. Il reste juste et utile (article 146 : plafond de 12 h par jour, repos quotidien). On met le constat légal **à côté**, jamais à sa place — même doctrine qu'au round 178.

## Décision appliquée

« S'ils ont travaillé un jour où il n'était pas programmé, si ce n'est pas dimanche alors c'est juste un jour de travail normal. »

Le planning personnalisé ne cherche plus à trancher les jours travaillés : il donne le seuil. Un jeudi pointé par un salarié planifié lundi-mardi-mercredi est un jour normal, à son seuil de 8 h — pas une journée exceptionnelle.

## ⚠️ Un test verrouillait le défaut

`overtimePresentation.test.jsx` attendait **0** pour une journée de 18 h. C'était le plafond des 16 h, écrit noir sur blanc dans une assertion. Le test est mis à jour, avec la raison écrite dedans : sans cela, la correction aurait ressemblé à une régression.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/services/featureService.js` | refus des horaires incomplets, propagation du motif |
| `src/utils/overtimePresentation.js` | appariement des sorties après minuit, borne à 18 h |
| `src/pages/HeuresSupplementaires.jsx` | un jour refusé reste visible |
| `src/components/OvertimeDashboard.jsx` | bandeau de refus, encart hebdomadaire |
| `src/pages/HeuresSupplementaires.css` | styles (conformes à la charte : 2 px, 4 tailles) |
| `src/services/__tests__/horairesIncompletsRefus.test.js` | 9 tests |
| `src/utils/__tests__/overtimeJourneeReelle.test.js` | 8 tests, horodatages réels |
| `src/lib/__tests__/ecartJourSemaine.test.js` | 8 tests |

## Ce qui reste à faire (côté données, pas code)

Les deux `employee_schedules` sont **toujours incomplets** en base. L'écran les signale désormais, mais il faut les corriger depuis Planning : un début (08:00) et une fin (17:00) pour chacun.

Tant que ce n'est pas fait, ces deux salariés n'auront **aucune** heure supplémentaire calculée — et c'est le comportement voulu.
