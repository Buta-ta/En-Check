# Tiroir des règles — le plancher, l'avis, le bogolan

Capture du **13/12/2026**, trois défauts signalés ensemble par le responsable,
testés sur **EN-NOUS** (entreprise béninoise).

## 1. « Ça m'autorise de descendre au-dessous des taux acceptés par la loi »

**Ce qui se passait.** Les quatre champs de taux portaient `min="0.01"`. L'écran
acceptait donc 10 %, 5 %, 1 % pour la première tranche, alors que l'article 147
pose **12 %** comme plancher. Le refus existait — mais **après** la saisie, dans
le service, et il ne disait pas quel chiffre était le bon.

**Ce qui change.** La borne basse de chaque champ **est** le plancher du pays,
lu dans la fiche (`src/data/pays/bj.js`), et la phrase sous le champ le nomme
avec son article :

| Champ | Borne | Source |
| --- | --- | --- |
| Taux normal | 12 % | art. 147 |
| Taux majoré | 35 % | art. 147 |
| Dimanche | 50 % | art. 147 |
| Jour férié | 50 % | art. 147 |

Aucun de ces quatre chiffres n'est écrit dans l'écran : tous viennent de
`verifierConformiteMajorations` / `reglesPays`, le **même module** que celui qui
refuse la sauvegarde. Un pays muet n'obtient pas de plancher inventé : la phrase
dit « ce pays ne fixe pas de taux ».

## 2. « Je ne vois pas les messages d'alerte, ils apparaissent derrière la modal »

**Pourquoi.** Les refus partaient en `toast` (`react-hot-toast`, `top-center`).
Un toast vit dans la couche du document ; le tiroir est une `<dialog>` modale,
peinte dans la couche supérieure du navigateur. Le message s'affichait donc
**sous** le voile : une tache floue, illisible.

**Ce qui change.** L'avis est un étage du tiroir, juste au-dessus du pied. Il
porte trois choses : ce qui n'a pas été enregistré, pourquoi, et le fait que la
saisie est conservée. `role="alert"`, et le focus part sur le champ fautif.

## 3. « Le message ne me dit pas si ça sauvegarde ma modification »

C'était vrai : la fenêtre se refermait sur un silence, et **réussir ressemblait
exactement à échouer**. Maintenant :

- le succès s'écrit **« Enregistré »** dans le même bloc, en sarcelle ;
- le tiroir **ne se referme plus tout seul** : le bouton devient « Fermer » ;
- le bouton plein « Sauvegarder » **disparaît** une fois enregistré — on ne
  réécrit pas ce qui vient d'être écrit.

L'avis meurt avec la frappe suivante : corriger efface le reproche.

## 4. Le bandeau du tiroir prend le bogolan

⚠️ **Corrigé le 14/12/2026 — ce paragraphe disait une erreur.** J'avais servi
l'image envoyée, l'avais nommée « bogolan » et je l'avais annoncée comme le
bogolan du tiroir. Ce n'était pas le bogolan de la maison : Paie, Contrat,
Absences et Références portent `paie-bogolan-haut.webp` / `paie-bogolan-bas.webp`,
et le pied y a **son propre dessin**.

Le tiroir prend donc le motif `bogolan`, partagé, à la hauteur de son dessin :
**76 px en haut, 32 px en bas**. Ce n'est pas un goût : à 28 px, une tuile du
fond bogolan fait 566 px pour un tiroir de 760 — le motif se répète une fois et
quart et la couture se voit. À 76 px, la tuile fait 1 536 px : une seule, aucun
raccord. L'image mal nommée a été retirée du dépôt.

⚠️ La page garde son aso-oke : le motif est **forcé** pour ce tiroir, il ne
change pas l'identité de l'écran.

---

# Deuxième passage — 13/12/2026, après la capture renvoyée

## 5. « Tu dis rien n'a été enregistré… mais tu l'enregistres et tu l'appliques »

**Ce qui a été vérifié, et ce qui ne l'a pas été.**

- Le **refus d'écriture est réel**. Sonde sur `saveOvertimeSettings` avec
  `{rate_normal: 10}` : `{ ok: false, motif: 'sous_plancher_legal' }`, et
  **zéro** appel `update` / `insert`. Rien n'entre en base.
- Mais une valeur illégale **peut déjà y être** — écrite avant que le contrôle
  existe. Mesuré : EN-NOUS a porté 20 % au second palier, la Pharmacie Blanche
  Gomes porte encore 20 % / 20 %.
- Et le produit **l'appliquait telle quelle** : `rate_normal ?? 25`,
  `rate_major ?? 50`, dans le moteur d'heures sup (`featureService`) **et** dans
  la paie (`payrollService`). Un taux refusé à la saisie restait donc le taux
  payé. C'est la moitié de la phrase qui était vraie : *« tu l'appliques quand
  même »*.

**Ce qui change — trois endroits, une seule règle.**

| Endroit | Avant | Maintenant |
| --- | --- | --- |
| `calculateOvertimeForEmployeeDay` | `parseFloat(config.rate_normal)` | taux bornés par `reglagesEffectifsPourPays` |
| `calculateOvertimePay` / `…HourlySalary` / `…DailySalary` | `overtimeSettings?.rate_normal ?? 25` | idem, avec le pays de l'entreprise |
| Écran | rien à dire | « déclaré 10 %, appliqué 12 % » |

`reglagesEffectifs` existait depuis le premier jour et **n'était appelé nulle
part** hors de ses tests. C'est ce trou qui est fermé.

⚠️ **Ce qui n'est pas fait, volontairement.** Le réglage en base **n'est pas
réécrit**. Corriger un taux de paie n'est pas réécrire la déclaration d'un
client : la ligne reste ce que l'entreprise a déclaré, le calcul refuse
seulement de descendre sous la loi, et l'écran invite à corriger. Une donnée
corrigée en silence est une donnée qu'on ne sait plus expliquer.

⚠️ **Un pays dont la loi n'est pas établie ne reçoit aucun plancher inventé.**
La République du Congo (`CG`) est dans ce cas : ses 20 % restent appliqués, et
`plancherApplique` vaut `false` pour qu'aucun écran ne prétende que la loi a
parlé.

## 6. « Ça m'autorise » — le champ lui-même

La capture montrait **« 10 » dans un champ qui porte `min="12"`**. `min` ne mord
pas pendant la frappe : le formulaire laissait donc écrire ce qu'il refusera au
clic. Les quatre champs sont maintenant ramenés à leur borne à la frappe
(`saisirDansLePlancher`), avec le **même** plancher que le `min` et que la
phrase — un chiffre recopié à trois endroits finit par diverger.

## 7. Le pied du tiroir était encore en aso-oke

La première pose n'avait réglé que la bande du **haut**. La règle générique
`.ec-cultural-bottom` (32 px) reprenait la main en bas : un tiroir à deux
maisons. Le pied prend maintenant le même bogolan, à 12 px.

## 8. Le tiroir se ferme quand on clique dans le vide

Demandé le 13/12/2026. `::backdrop` n'est pas un élément du DOM : un clic sur le
voile atterrit sur le `<dialog>` lui-même, et c'est ce que teste le gestionnaire.
⚠️ **Pas pendant une écriture** (`busy`) : c'est le seul moment où fermer
retirerait le « Enregistré » que la personne attend.

## Les tests

- `overtimePage.test.jsx` — ⚖️ les quatre `min` valent 12 / 35 / 50 / 50 et la
  phrase nomme le minimum et son article ; le refus est **dans** le tiroir avec
  `role="alert"` ; la réussite dit « Enregistré » et laisse le tiroir ouvert.
- `plafondBranche.test.js` — le module refuse 10 % (manquement 10 < 12),
  accepte exactement 12/35/50/50, et l'écran ne recopie aucun chiffre en dur.
- `tauxStockesSousLePlancher.test.js` — **le cœur du deuxième passage** :
  les taux stockés sont relevés, un pays non établi n'est pas corrigé au
  hasard, le moteur d'heures sup sort 12/35/50 au lieu de 10/20/0,01, et le
  bulletin paie `2 h × taux × 1,12`.
- `tiroirFermeAuClicExterieur.test.jsx` — voile / corps / pied, et le clic
  ignoré pendant une écriture ; les deux bandeaux portent le bogolan.
- `overtimePage.test.jsx` — une frappe de « 10 » ressort à « 12 », une frappe
  de « 60 » passe ; le bloc « votre réglage passe sous la loi » nomme le
  déclaré **et** l'appliqué.


---

# Troisième passage — 13/12/2026, les six demandes

Capture : `six-points.png`.

## 1. Le clavier est libre — c'était moi qui l'avais verrouillé

J'avais ajouté `saisirDansLePlancher` : à chaque frappe, la valeur sous le
plancher était **remplacée**. Sélectionner « 25 », taper `1` → le champ passait
à `12` ; le `0` suivant donnait `120`. Impossible d'écrire 10 %, curseur qui
saute, il ne restait que les flèches. **La fonction est supprimée.** La borne
native `min` reste (elle ne retire rien au clavier), le refus de l'illégal
appartient au moteur et à la paie, pas au clavier de qui constate l'écart.

## 2. L'alerte rouge, sous le champ concerné

« 10 % est inférieur au minimum légal de 12 % (art. 147) — Bénin. Rien ne sera
enregistré sous ce seuil ; le calcul et la paie appliquent le minimum. »

⚠️ Rouge assumé (`--charte-erreur`) **contre** la lettre de C7 : le fondateur l'a
demandé deux fois, et un taux sous le plancher est ce qui fait payer un salarié
moins que la loi. Le mot reste dans la phrase — la couleur ne porte jamais seule.

⚠️ L'alerte ne s'affiche **que là où un plancher est établi**. Au Congo, on ne
peut pas écrire « inférieur au minimum légal » : on ne l'a pas lu.

## 3. Chaque refus est nommé, et l'avis s'efface au clic

Avant : « Rien n'a été enregistré » pour le plafond vide, l'alerte sans seuil, le
refus de plancher **et** la panne réseau — et l'avis du clic précédent restait à
l'écran, identique, si bien qu'un second clic semblait produire le même message.

Maintenant : `setAvisReglages(null)` est la **première ligne** du gestionnaire, et
le titre nomme la ligne fautive (`— Heures supplémentaires (1re tranche)`), avec
tous les manquements cités, et le focus sur **son** champ (plus de focus
systématique sur `rate_normal`). Le succès cite les quatre taux écrits et l'heure.

## 4. Les deux bandeaux : la même image, à la même échelle

⚠️ **Mesuré, pas supposé.** L'image fait 1 243 × 46. En `auto 100%`, elle donnait
une tuile de **757 px** pour un tiroir de **760** — un raccord de 3 px au bord
droit. Le pied, à 12 px, retombait sur une tuile de 324 px répétée 2,3 fois : le
même fichier, une autre échelle, donc un autre dessin à l'œil.

Les deux bandes servent maintenant la **même image à la même échelle**
(`100% 28px`, sans répétition) ; le bas en montre la tranche basse. C'est un
liséré découpé dans le même tissu, pas un second motif.

## 5. L'en-tête était cassé par une virgule

```css
.ot-rules-header,          /* ← la virgule */
/* ═══ L'AVIS DE SAUVEGARDE … */   ← sept lignes de commentaire
.ot-releve { … }           /* ← le corps de la règle partait ici */
```

Le commentaire s'était glissé entre le sélecteur et son corps :
`.ot-rules-header` n'a jamais reçu `display: flex`, donc `justify-content:
space-between` ne faisait rien et **la croix tombait sous le titre, collée à
gauche** — exactement la capture. La règle est complète et unique, et
`.ot-rules-header > :last-child { margin-left: auto }` empêche la rechute.

## 6. « Ce pays ne fixe pas de taux » était faux

La fiche `cg.js` ne dit pas que Brazzaville n'a pas de majoration : elle dit
qu'**aucun texte congolais n'a été lu**. Trois cas distincts désormais :

| Cas | Phrase |
| --- | --- |
| Bénin (plancher établi) | « minimum légal 12 % (art. 147) » + alerte |
| Congo, CI, SN (fiche non lue) | « règles non établies pour ce pays (non validée) : votre valeur est appliquée telle quelle » |
| Aucune fiche | « aucun référentiel pour ce pays » |

Et `CG` / `CD` ont enfin leur nom à l'écran — « Congo-Brazzaville »,
« Congo-Kinshasa (RDC) » — parce qu'un comptable ne lit pas « CG » comme un pays.
