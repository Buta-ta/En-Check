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

L'image désignée est servie **telle quelle** :
`public/images/tiroir-regles-bogolan.webp` (1 243 × 46, le fichier fourni, sans
retouche), répétée à une hauteur de 28 px — la hauteur de la page (40 px)
mangerait deux champs dans une planche de 720 px. Liseré de 12 px en bas.

⚠️ La page garde son aso-oke : le motif est **forcé** pour ce tiroir, il ne
change pas l'identité de l'écran.

## Les tests

- `overtimePage.test.jsx` — ⚖️ les quatre `min` valent 12 / 35 / 50 / 50 et la
  phrase nomme le minimum et son article ; le refus est **dans** le tiroir avec
  `role="alert"` ; la réussite dit « Enregistré » et laisse le tiroir ouvert.
- `plafondBranche.test.js` — le module refuse 10 % (manquement 10 < 12),
  accepte exactement 12/35/50/50, et l'écran ne recopie aucun chiffre en dur.
