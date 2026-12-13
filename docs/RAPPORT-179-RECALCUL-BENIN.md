# Rapport 179 — Recalcul des entreprises béninoises

**Date** : 24 octobre 2026 · **Commit** : `966ca1c` · **Suite** : 354 fichiers / 5098 tests / 0 échec

---

## Le périmètre, tel que vous l'avez fixé

> « il s'agit de la branche bénin donc concerne que les entreprises enregistrées au Bénin dans En-Check. Toutes les périodes possibles. »

**Toutes les périodes possibles = toutes les périodes qui ont déjà un bulletin.**

Il n'existe pas de bulletin pour le 3 février ; il en existe un pour février. Recalculler des périodes qui n'ont jamais été remises créerait des documents que personne n'a demandés — une paie rétroactive, pas un recalcul.

Le périmètre est donc : **entreprises dont `country_code` vaut exactement `BJ`** × **périodes de paie réellement remises**, lues en base.

## Ce que le service ne fait pas

**Il n'y a qu'une seule paie.** `recalculEntreprisesBjn.js` n'implémente aucun calcul : il appelle `buildPayrollSlip`, exactement comme l'écran Fiches de paie. Une deuxième implémentation divergerait au premier correctif — et on aurait deux vérités pour un même bulletin.

## Trois temps, volontairement séparés

| Temps | Ce qu'il fait | Ce qu'il écrit |
|---|---|---|
| `preparer` | Lit les périodes, recalcule, compare au remis | **rien** |
| le rapport | Liste les hausses, les baisses, les échecs | rien |
| `appliquer` | Écrit les rectifications | exige `confirmer: true` |

Un appelant qui fusionne les trois obtient un bouton qui réécrit la paie de toutes les entreprises d'un clic. Ce round ne le fournit pas.

## Trois pièges traités

### 1. Le dédoublonnage des périodes

40 salariés sur janvier rendent 40 lignes `employee_payslips` avec la même période. Sans dédoublonnage : la même période serait recalculée 40 fois, et **le premier passage créerait déjà les rectifications du second**. On recalculerait des bulletins qu'on vient de créer.

### 2. Une lecture en échec LÈVE

Une liste vide dirait « aucune période à recalculer ». C'est faux, et c'est rassurant. Le pire des deux mensonges.

### 3. La rectification complète

`construireChampsRectification` écrit la ligne **entière**. Une rectification sans `total_earnings` ni `taxation` n'est pas « moins détaillée » : elle est **fausse**. Le PDF régénéré afficherait zéro retenue, et le salarié recevrait un document qui ne correspond ni à l'original ni au nouveau calcul.

| Repris de l'original | Non repris | Raison |
|---|---|---|
| En-tête société, signatures, mention légale, devise | `slip_number` | Le numéro appartient à l'original ; deux documents ne peuvent le partager |
| `taxation`, `employee_extra` | `sent_at`, `sent_by`, `status` | La rectification n'a pas été remise ; la dater de l'envoi original ferait croire le contraire |
| `annual_cumuls`, `leave_balance` | `id`, `created_at` | La base les attribue |

La rectification est enregistrée en **brouillon**, pas « envoyée ».

## Traçabilité

Chaque rectification porte dans son `details.recalcul` : le motif, l'article (142 et 147), le barème appliqué, les heures supplémentaires retenues, les heures déjà payées et le détail par semaine. Un contrôleur peut dire d'où vient le document sans ouvrir le code.

## Ce qu'il reste avant un lancement réel

| | |
|---|---|
| Exécution | Le service est prêt ; il doit être déclenché depuis l'application (elle seule a la session). |
| Taux horaire | `buildPayrollSlip` lit `settings.hourly_divisor` (défaut 173,33). À vérifier entreprise par entreprise avant un lot massif. |
| Couverture BJ | 12/13 règles (bloquant : `retenue_sur_salaire`) |
| Baisses | Régularisées avec le motif `TROP-PERCU` — la créance reste à traiter selon votre décision. |

## Ce que ce round ne prétend pas

Je n'ai **pas** exécuté le recalcul sur vos données : je n'ai pas de session applicative dans cet environnement. Ce qui est livré, c'est le moteur et son rapport — pas des bulletins rectifiés.
