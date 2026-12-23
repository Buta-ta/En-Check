-- Lecture seule. Les compteurs sont cumulatifs depuis leur dernière remise à
-- zéro et peuvent aussi être évincés ; ils ne prouvent pas l'absence d'un
-- client dormant. Aucune requête ni donnée de bulletin n'est affichée.
select jsonb_build_object(
 'debut_statistiques', (select stats_reset from extensions.pg_stat_statements_info),
 'variantes_postgrest_upsert_bulletins', count(*) filter (
   where lower(query) like '%pgrst_source as (insert into %employee_payslips%'
   and lower(query) like '%on conflict%'),
 'appels_postgrest_upsert_bulletins', coalesce(sum(calls) filter (
   where lower(query) like '%pgrst_source as (insert into %employee_payslips%'
   and lower(query) like '%on conflict%'),0)
) as audit from extensions.pg_stat_statements;
