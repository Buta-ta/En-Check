# B — préparation des tests de refus de compatibilité

## Portée

Ajout de `src/services/__tests__/compatibilitePaieRefus.test.js`, sans changement fonctionnel, SQL, résolveur partagé ou activation. Cette préparation complète le lot B `ad0b48d17ccf393e3199bb107c6c6fc83e1ae010` ; elle ne ferme pas la garde serveur attendue de A.

## Tests exécutables

Six nouveaux tests de propagation applicative :
- refus de grille propagé par le chargeur historique et par le chargeur de recette, même avec salariés/badges vides ; cause conservée et mode strict demandé ;
- erreur RPC refusée aussi quand sa réponse contient une liste de cases vide ;
- rejet réseau sans repli ;
- refus pendant le contrôle de fraîcheur empêchant sa validation.

Ces tests injectent des erreurs de transport/service. Ils ne démontrent pas que le serveur produit réellement ces erreurs. Aucun nom de garde, champ de version ou SQLSTATE n'est présumé.

## Critères non validés

Six `it.todo` explicites recensent les preuves restant à écrire/exécuter une fois le mécanisme concret de A publié : chargeur historique d'une entreprise nouveau contrat, état inconnu/illisible, adaptateurs directs, SELECT/RPC historique à zéro ligne et multi-entreprises, chemins privilégiés, non-régression entreprise hors contrat. Ils ne comptent pas comme tests réussis. Les vérifications serveur réelles doivent être contre-vérifiées par D.

Le lot actuel ne lit pas encore un état serveur de compatibilité sur tous les chemins historiques : une réponse vide réussie peut toujours être indiscernable d'une vraie absence de données. Il ne faut donc ni annoncer la garde complète ni activer le nouveau contrat. Un client hors ligne incompatible ne peut pas être arrêté rétroactivement par ces tests ; son exclusion avant activation reste à définir avec A.

## Commande et résultat

```sh
VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=test npx vitest run src/services/__tests__/compatibilitePaieRefus.test.js src/services/__tests__/sourcesPaieFiables.test.js src/services/__tests__/lectureCasesPaie.test.js src/pages/__tests__/FichesPaieCases.test.jsx
```

Résultat : **19 tests réussis, 6 TODO, 4 fichiers**, code de sortie 0. Parmi les 19 tests réussis, 6 sont nouveaux. Sortie conservée dans `preuves-agent-b-paie/preparation-refus.txt` (couleurs ANSI et blancs de fin normalisés).

Aucun nouveau build : aucun code applicatif modifié. Aucun accès métier ou test de production ; uniquement tests locaux à services simulés. Aucun GRANT, déploiement ni activation.
