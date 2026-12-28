-- Scan périodique du repos quotidien; inactif jusqu'au déploiement/configuration.
begin;
create or replace function public.radar_repos_quotidien_declencher()
returns void language plpgsql security definer
set search_path=pg_catalog,public,net as $$
declare v_url text; v_secret text;
begin
  select valeur into v_url from public.encheck_parametres where cle='radar_daily_rest_url';
  select valeur into v_secret from public.encheck_parametres where cle='radar_daily_rest_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/radar-daily-rest$'
     or v_secret is null or length(v_secret)<32 then
    raise warning 'Scan Radar repos quotidien non configuré'; return;
  end if;
  perform net.http_post(url:=v_url,
    headers:=jsonb_build_object('Content-Type','application/json','x-radar-daily-secret',v_secret),
    body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.radar_repos_quotidien_declencher() from public,anon,authenticated;
select cron.schedule('encheck-radar-daily-rest','*/15 * * * *','select public.radar_repos_quotidien_declencher()');
select cron.alter_job(jobid,active:=false) from cron.job where jobname='encheck-radar-daily-rest';
commit;
