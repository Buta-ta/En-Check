# Deux listes de recommandations portent les mêmes numéros

**Constat, 24/10/2026.** Un « R7 » ne désigne pas la même chose selon le
document qu'on ouvre. Ce n'est pas un détail de rédaction : quelqu'un qui lit
« R7 est fait » dans un rapport peut croire qu'un chantier de l'audit
algorithmique est livré, et inversement.

---

## Les deux listes

### Liste A — `docs/AUDIT-ALGORITHMES-ET-ANTICIPATION.md`

Une liste de **chantiers d'algorithmes et d'anticipation**, avec un tableau
E / É / R (effort, coût écran, risque sémantique).

| Chantier | Objet |
|---|---|
| R5 | rapatrier les fonctions producteur |
| R1-fin | page « Signaux » en lecture seule |
| C5-mince | journal des décisions |
| R3 | écran des seuils |
| R1-complet | pont + feedback |
| R2 | sept détecteurs |
| R4 | preuve jointe |
| **R7** | **insight prescriptif** — passer le tableau de bord du descriptif à l'actionnable |
| R6 | niveau 2 de la cascade d'estimation |

### Liste B — les rapports 189 à 193 (le droit et les fiches pays)

Une liste de **lots sur le socle juridique et le contrat**, suivie par les
rapports de round.

| Lot | Objet | Où |
|---|---|---|
| R1 | la base du socle versionné | rapport 189 |
| R2 | l'écran `/socle-juridique` | rapport 189 |
| R3 | la page Contrat unique | rapport 190 |
| R4 | vérifier le contrat saisi | rapport 190 |
| R5 | un temps partiel n'a pas le seuil de 40 h | rapport 190 |
| R6 | un CDD qui finit, un essai qui s'achève | rapport 190 |
| **R7** | **l'âge de la preuve** | rapport 192 |

---

## Ce que ça donne, concrètement

| Ce qu'on lit | Liste A | Liste B |
|---|---|---|
| « R5 » | rapatrier les fonctions producteur | un temps partiel n'a pas le seuil de 40 h |
| « R6 » | niveau 2 de la cascade | un CDD qui finit |
| « R7 » | insight prescriptif | l'âge de la preuve |

Trois collisions sur sept numéros. **Aucune des deux listes n'a été renommée** :
elles sont toutes deux citées dans des documents existants, et changer les
numéros casserait les renvois. On les distingue par leur origine, pas par leur
numéro.

---

## La règle d'écriture, à partir de maintenant

**Ne jamais écrire « R7 » seul dans un document, un commit ou un rapport.**

| Au lieu de | Écrire |
|---|---|
| `R7 — âge de la preuve` | `R7 (droit) — âge de la preuve` |
| `R7 — insight prescriptif` | `R7 (audit algo) — insight prescriptif` |
| `R3 terminé` | `R3 (droit) — la page Contrat, terminée` |

Les mentions « (droit) » et « (audit algo) » suffisent. Elles sont courtes, et
elles n'obligent personne à ouvrir un document pour savoir de quoi on parle.

---

## Ce qui a été livré, et sous quel numéro

| Date | Liste B | État | Commit |
|---|---|---|---|
| 24/10/2026 | R1, R2 (droit) | livrés | rapport 189 |
| 24/10/2026 | R3, R4, R5, R6 (droit) | livrés | `b08a4b8`, `8bd1b8f`, `6eb39d2`, `2ec1457` |
| 24/10/2026 | **R7 (droit)** | **livré** | `a669a79` (round 192) |

**Du côté de la liste A, rien n'est livré** dans ces rounds. Les chantiers
`R1-fin`, `R2` (sept détecteurs), `R7 (audit algo)` restent ouverts, avec leurs
dépendances déclarées dans l'audit.
