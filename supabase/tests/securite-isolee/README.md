# Sécurité isolée et intégration — tests reproductibles

Lot de vérification pour la semaine personnalisable. Données fictives uniquement.
Aucun accès à la production. Aucun fichier de la branche du propriétaire n'est modifié.

## Trois niveaux de preuve (à ne jamais confondre)

| Niveau | Outil | Ce qu'il prouve | Ce qu'il ne prouve pas |
| --- | --- | --- | --- |
| PGlite | `npx vitest run` (fichiers `*Sql.test.js`, `horaires*`) | logique SQL, refus, ordre d'installation | rôles réels, concurrence, appareils |
| PostgreSQL réel | `rejeu_propre.sh` | le dépôt s'installe-t-il seul sur un Postgres neuf | droits Supabase, RLS réelle |
| Supabase Auth / RLS | **non exécuté** | — | nécessite un projet Supabase de test ou Docker (indisponible ici) |

## Exécuter

    git archive <sha> | tar -x -C /tmp/ref
    bash supabase/tests/securite-isolee/rejeu_propre.sh /tmp/ref <dossier_bin_postgres>

Le dossier bin de PostgreSQL peut venir du paquet Python `pgserver`.

## Résultat constaté (3a6fc8d)

- Rejeu PostgreSQL : **156 migrations, 33 réussies, 123 en échec** (`resultats/rejeu-migrations-3a6fc8d.txt`).
  Cause principale : tables de base absentes du dépôt (`enterprises`, `employees`,
  `payroll_settings`, `attendances`…) et extension Supabase `pg_cron` absente.
- PGlite : **24 fichiers, 201 tests réussis** (`resultats/pglite-ciblés.txt`).

Conclusion : le dépôt ne contient pas le schéma de base. Tant qu'il ne le contient pas,
aucune preuve PostgreSQL d'installation n'est possible.
