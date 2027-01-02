-- CANDIDAT INACTIF, hors migrations. À ne pas appliquer sans revue.
-- DEBUT_GARDE_PROTOTYPE
DO $$ BEGIN RAISE EXCEPTION 'Planification rappel interdite avant validation complète'; END $$;
-- FIN_GARDE_PROTOTYPE
begin;
create or replace function public.prototype_rappel_declencher()
returns void language plpgsql security definer set search_path=pg_catalog,public,net as $$
declare v_url text; v_secret text;
begin
  select valeur into v_url from public.encheck_parametres where cle='rappel_accident_url';
  select valeur into v_secret from public.encheck_parametres where cle='rappel_accident_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/rappel-accident-notifications$'
    or v_secret is null or length(v_secret)<32 then
    raise warning 'Worker rappel accident : configuration absente ou invalide'; return;
  end if;
  perform net.http_post(url:=v_url,headers:=jsonb_build_object('Content-Type','application/json','x-rappel-secret',v_secret),body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.prototype_rappel_declencher() from public,anon,authenticated;
select cron.schedule('encheck-rappel-accident','* * * * *','select public.prototype_rappel_declencher()');
select cron.alter_job(jobid,active:=false) from cron.job where jobname='encheck-rappel-accident';
commit;
