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

## Sonde D6 : objets `semaine_*` et `fiche_horaire_lecture`

Script : `sonde-semaine-fiche.sh`. Rapport : `resultats/D6-semaine-fiche-rapport.md`.

Prérequis (rien de propre au poste n'est codé en dur) :
- PostgreSQL avec `initdb`, `pg_ctl`, `psql` : `D6_PGBIN` (défaut : `pg_config --bindir`, sinon le PATH).
- Export figé de la référence : `mkdir -p /tmp/ref && git archive 3a6fc8d | tar -x -C /tmp/ref` ; `D6_REF=/tmp/ref`
  (défaut : dépôt courant, qui doit contenir `supabase/migrations/`).
- Port libre : `D6_PORT` (défaut 55440) ; le script s'arrête si le port est occupé.
- `D6_BASE=none` (défaut) ou `squelette` (ajoute `supabase/outils-sql/squelette-supabase-local.sql`).
- Sorties dans `resultats/sonde-<base>/`. Le cluster et son dossier temporaire sont supprimés à la sortie.

Exemple : `D6_REF=/tmp/ref D6_PGBIN=/chemin/bin D6_BASE=squelette ./sonde-semaine-fiche.sh`

`resultats/d6-sonde-fonctions.sh` accepte les mêmes variables (`D6_REF`, `D6_PGBIN`, `D6_PORT`).

Limites : `auth.jwt()`/`auth.uid()` sont simulés ; ce ne sont ni Supabase Auth ni RLS réelles.
