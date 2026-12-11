# Rapport 180 — L'écran de recalcul

**Date** : 24 octobre 2026 · **Commit** : `0e94542` · **Suite** : 356 fichiers / 5118 tests / 0 échec

---

## Pourquoi cet écran

Le moteur de recalcul n'avait **aucun déclencheur**. Un service qu'aucun écran n'appelle est un service mort — exactement comme le constat de l'article 147 l'était avant le round 178.

Il fallait donc un écran. Et un écran qui réécrit la paie de toutes les entreprises d'un pays ne se conçoit pas comme un bouton.

## L'ordre des gestes EST la sécurité

| Geste | Ce qu'il fait | Ce qu'il écrit |
|---|---|---|
| **Calculer les écarts** | Lit, recalcule, compare | **rien** |
| Le rapport | Baisses, hausses, échecs | rien |
| **Écrire** | Tape `RECALCULER` puis clique | les rectifications |

**Pourquoi un mot tapé et pas une case à cocher.** Une case se coche par réflexe. Un mot se tape. Réécrire la paie de toutes les entreprises d'un pays ne doit pas être accessible par un clic au mauvais endroit.

## Réservé au super-admin

L'écran n'apparaît que pour `super_admin`. Réécrire la paie de toutes les entreprises béninoises n'est pas une action d'entreprise, c'est une action de plateforme.

Le service, lui, ne dépend pas de l'écran : il applique son périmètre par le pays, pas par ce qui est affiché.

## Ce que le rapport met en premier

**Les baisses.** Le salarié a déjà reçu l'argent : c'est le cas qui demande une décision humaine. Le détail est replié par défaut mais **présent et compté** — le cacher entièrement serait les effacer du rapport. Le nombre de baisses est rappelé au moment de décider.

**Les échecs ne sont jamais repliés.** Un `<details>` fermé cacherait que le lot n'est pas complet. Un lot à moitié traité qui se présente comme complet est pire qu'un échec franc.

## Deux défauts trouvés en branchant

### 1. La rectification partait d'un original vide

La requête ne lisait ni `currency` ni `details`. Or `construireChampsRectification` en tire l'en-tête société, les signatures, la mention légale et la devise.

Sans eux, la rectification aurait « réussi » en produisant un document **faux** : pas seulement incomplet, faux. Le PDF régénéré n'aurait plus eu l'en-tête de l'entreprise.

Corrigé : la requête lit `details`, et chaque ligne transporte l'original entier.

### 2. Le CSS utilisait des variables inexistantes

Les espacements de la charte sont **numérotés** (`--charte-espace-4`), pas nommés (`--charte-espace-m`). Huit variables sur vingt-et-une n'existaient pas — le CSS aurait été silencieusement ignoré par le navigateur.

Un test vérifie désormais que toute variable `--charte-*` utilisée est définie dans `tokens.css` ou `charte.css`.

> Mon premier jet de ce test était lui-même faux : il ne lisait pas `src/styles`, où vivent les tokens, et sa regex `[a-z-]+` s'arrêtait avant les chiffres. Corrigé — mais il faut le dire, un test qui échoue pour la mauvaise raison ne protège rien.

## Ce que l'écran ne prétend pas faire

- Il **ne déclenche pas** l'envoi aux salariés : les rectifications sont en brouillon.
- Il **n'écrase aucun original** : la rectification s'ajoute à côté.
- Il **ne masque aucun échec**.

## Utilisation

L'écran est monté dans **Heures supplémentaires**, visible pour un `super_admin`. Le parcours :

1. « Calculer les écarts » — attendre la fin du calcul (long sur un historique étendu) ;
2. lire le rapport : baisses, hausses, échecs ;
3. taper `RECALCULER`, puis « Écrire N rectification(s) » ;
4. les rectifications sont en brouillon, à envoyer depuis Fiches de paie.

## Points à vérifier avant un lancement réel

| | |
|---|---|
| Diviseur horaire | Défaut 173,33. Un diviseur différent rend tous les montants d'heures supplémentaires faux. |
| Couverture BJ | 12/13 règles (bloquant : `retenue_sur_salaire`) |
| Volume | Un historique de plusieurs années × plusieurs entreprises peut être long ; l'écran n'a pas de reprise sur incident, une erreur laisse le lot tel quel. |
