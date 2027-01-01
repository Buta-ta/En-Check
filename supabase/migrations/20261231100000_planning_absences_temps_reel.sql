-- La barre intelligente affiche le planning de la semaine : une absence posée ou
-- retirée doit arriver sans rechargement. La table `absences` rejoint la publication
-- temps réel (idempotent). Les exceptions datées ne sont PAS publiées : leur table est
-- fermée à la lecture directe (protection des horaires), elles restent relues par RPC.
do $$
begin
  if to_regclass('public.absences') is null then
    raise notice 'Table public.absences absente : publication ignorée.';
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'absences'
  ) then
    execute 'alter publication supabase_realtime add table public.absences';
  end if;
end $$;
