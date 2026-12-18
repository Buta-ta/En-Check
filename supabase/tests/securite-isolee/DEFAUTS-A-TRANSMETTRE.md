# Défauts à transmettre à l'agent propriétaire (branche `arena/329875d3-en-check`)

Constats sur la référence `3a6fc8dadd68cf540dda286276c75895f2541b92`. Aucun fichier du propriétaire n'a été modifié.

## D1 — Schéma de base non versionné (bloquant pour toute preuve PostgreSQL)
- Rejeu sur PostgreSQL neuf : 156 migrations, **33 réussies, 123 en échec**.
- 75 échecs « relation does not exist » : `public.enterprises` (19), `public.employees` (8),
  `public.admins` (6), `public.attendances`, `public.employee_payslips`, `public.overtime_settings`,
  `public.employee_schedules`, `public.pointage_bornes`, etc.
- Action : versionner un instantané DDL de base (ou une migration de socle) vérifiable sur un Postgres neuf.

## D2 — Dépendance à une extension Supabase
- `20261012000001_radar_foundation.sql` exige `pg_cron`, absent d'un PostgreSQL standard.
- Action : isoler la dépendance ou documenter le prérequis dans le rejeu.

## D3 — Le fichier « intégral du dépôt » n'est pas autonome
- `COORDINATION_PRODUCTION.md` indique : « Pour un rejeu, utiliser le fichier intégral du dépôt »
  (`20261217212049_installation_moteur_session_verrouille.sql`).
- Or ce fichier échoue sur un Postgres neuf à la ligne 483 : `relation "public.employee_schedules" does not exist`.
- Action : corriger la phrase du document, ou rendre le fichier rejouable avec ses prérequis.

## D4 — Ordre d'installation : dépendance non satisfaite
- `20261215090000_socle_juridique_versionne.sql` échoue : `function public.encheck_est_super_admin() does not exist`.
- `20261218000001_radar_sept_detecteurs.sql` échoue : `type "public.radar_signals" does not exist`.
- Action : vérifier l'ordre réel des migrations et leurs prérequis.

## D5 — Preuves non disponibles dans cet environnement
- **Supabase Auth et RLS réelles : non testées.** Pas de Docker, pas de projet de test.
  Le boot simule `auth.uid()` via les claims PostgREST ; ce n'est pas Supabase Auth.
- **Concurrence multi-connexions : non testée** au niveau des RPC versionnées (PGlite est mono-connexion).
- **Parcours intégré Planning → sauvegarde → second contexte → Pointages → paie : non exécutable de bout en bout**
  faute de schéma (D1). Seuls les tests PGlite ciblés passent.

## Ce qui est vérifié
- PGlite : 24 fichiers, 201 tests réussis (`resultats/pglite-ciblés.txt`).
- Rejeu PostgreSQL : reproductible (`rejeu_propre.sh`), résultat identique deux fois.

## D6 — « Réussie » ne veut pas dire « correcte »
- Sur base vide, 33 migrations passent. Parmi elles, des migrations `semaine_*` et `fiche_horaire_lecture`
  passent alors que leurs tables de référence n'existent pas. Il faut vérifier qu'elles n'ont pas été
  silencieusement ignorées (blocs conditionnels) plutôt que réellement appliquées.
- Objets créés par les 33 réussies sur base vide : 11 tables, 56 fonctions, 11 types, 8 politiques RLS,
  extension `plpgsql` seule.
