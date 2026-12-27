-- Pointages doit recevoir immédiatement les changements des horaires sources.
-- Les exceptions datées restent protégées et continuent d'être lues via RPC.
do $$
declare
  t text;
begin
  foreach t in array array['employee_schedules', 'work_schedules'] loop
    if to_regclass(format('public.%I', t)) is null then
      raise notice 'Table public.% absente : publication ignorée.', t;
      continue;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
