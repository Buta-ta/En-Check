# Reprise — semaine personnalisable (horaires et heures sup versionnées)

Document de reprise. Il dit ce qui est vérifié, ce qui ne l'est pas, et ce qui
reste à décider. Rien de ce qui suit n'est déployé.

## 1. État vérifié (lecture seule)

| Élément | État |
| --- | --- |
| Branche de travail | `arena/329875d3-en-check`, dernier commit `d117394` |
| PR | #681, **brouillon**, ouverte, `mergeStateStatus: CLEAN` |
| CI du dernier commit `d117394` | **succès** |
| CI des commits `3a7112d` et `69b2be5` | échec (commits antérieurs, non dernière tête) |
| Prototypes SQL | `supabase/preparations/horaires/` — 21 fichiers, **non installés** |
| Production | aucune table ni fonction `encheck_semaine_*` (constat du document de coordination) |
| Décision | **pas de bascule** (`COORDINATION_PRODUCTION.md`) |

Ce document a été écrit depuis `arena/a92316b2-en-check`. Les tests du travail
repris n'ont pas été relancés ici : la session est sur une autre branche et ne
peut pas changer de branche.

## 2. Risque de sécurité en production (urgent, indépendant de la semaine)

`encheck_pause_prevue` est une fonction `SECURITY DEFINER`, exécutable par
**`anon`** et par **`authenticated`**, mesuré en production le 15/12/2026.
Le document de coordination signale aussi qu'elle intercepte des exceptions.

Mesure à prendre, dans cet ordre :
1. Lister les appelants réels (web, borne, Flutter) et vérifier s'ils passent
   une session authentifiée.
2. Si un appelant est anonyme, le corriger avant toute révocation.
3. Révoquer `EXECUTE` pour `anon` seulement après l'étape 2.

Ne pas révoquer l'accès tant que les anciens clients ne sont pas migrés : le
document de coordination l'interdit.

### Vérification des appelants (lecture seule, 15/12/2026)

- **Appelant réel en production** : l'application Pointage Flutter
  (`En-Check-App-Pointage`, `lib/services/pause_service.dart`, fonction
  `pausePrevue`) appelle directement `encheck_pause_prevue` avec identifiant
  salarié et date, **sans session**. Sur erreur, elle retourne `trouvee: false`.
- **Volume** : 94 appels de premier niveau par `anon` mesurés (relevé du
  dépôt, `identite/pages/employes.md`). Le compteur ne prouve pas l'identité
  des clients.
- **Risque réel** : la fonction n'a pas de contrôle de session dans son corps.
  Qui connaît l'identifiant d'un salarié peut lire ses pauses prévues.
- **Donc** : l'accès `anon` n'est pas un oubli isolé, il est utilisé par la
  production. Le révoquer maintenant casserait les pauses de l'app Pointage.
  Le dépôt le dit déjà (migration `20261205000003`, relevé `employes.md`).
- **Ordre correct** : (a) créer une RPC liée au jeton du salarié ou de la
  borne, (b) migrer l'app Flutter vers cette RPC et publier, (c) seulement
  ensuite révoquer `anon` sur l'ancienne. Ne pas corriger l'ancienne fonction
  en place : tout changement de contrôle la fera échouer côté Flutter.

## 3. Blocages avant toute activation

1. **Anciennes sessions** : une réponse `trouvee:false` ne prouve pas l'absence
   de pause. Il faut une source fiable et des tests de transition ancien/versionné.
2. **Droits réels** : les tests PGlite simulent les rôles. Revue sécurité,
   concurrence réelle, comptes et jetons légitimes, isolation par entreprise.
3. **Flutter** : PR #105 dans `En-Check-App-Pointage`, à fusionner par son équipe.
   Le compteur de file hors ligne n'existe pas encore côté Flutter.
4. **Cache Pointage** : la PR #105 supprime la relecture du cache journalier en
   ligne ; définir le comportement hors ligne.
5. **Anciens clients** : inventaire des appareils encore en circulation et mise à
   jour, ou compatibilité serveur sûre.
6. **Paie et heures sup** : le décompte hebdomadaire béninois n'est pas tranché
   (art. 147 : semaine ou jour). Les calculs versionnés ne produisent pas de
   montant payable. Le résultat du prototype reste `simulation_hors_paie`.
7. **Pilote** : sans heures supplémentaires (accepté), avec un marqueur
   d'entreprise, un contrôle serveur qui refuse les heures sup versionnées, et
   un retour arrière testé.

## 4. Décisions à prendre (par l'utilisateur)

- **Activation par entreprise** : décidée par l'entreprise elle-même (choix de
  l'utilisateur). Cela ne résout pas la question légale ci-dessous : une
  entreprise qui choisit le pilote doit savoir que le décompte béninois des
  heures sup n'est pas tranché.

- Sur quelle branche poursuivre : `arena/329875d3-en-check` (il faut une session
  sur cette branche) ou une nouvelle branche issue de `main`.
- Qui relit la partie sécurité des RPC (décision de l'utilisateur, à désigner).
- Qui tranche le décompte hebdomadaire béninois.
- Qui valide la fermeture de l'accès `anon` une fois l'app Flutter migrée.

## 5. Ordre proposé

1. Vérification des appelants de `encheck_pause_prevue` (lecture seule).
2. Revue sécurité de la PR #681 et des RPC versionnées.
3. Fusion de la PR Flutter #105 par son équipe, puis recette sur tablette réelle.
4. Décision métier sur les heures sup béninoises.
5. Pilote d'une entreprise, sans heures sup, avec retour arrière prêt.
