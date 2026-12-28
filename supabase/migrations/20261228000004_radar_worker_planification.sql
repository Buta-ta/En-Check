-- Planification du worker Radar installée mais inactive par défaut.
-- Utilise les paramètres secrets serveur déjà administrés par l'installation
-- de `encheck_resume_quotidien_declencher`.
begin;

create or replace function public.radar_notification_declencher()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, net
as $$
declare
  v_url text;
  v_secret text;
begin
  select valeur into v_url from public.encheck_parametres where cle='radar_notification_url';
  select valeur into v_secret from public.encheck_parametres where cle='radar_notification_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/radar-notifications$'
     or v_secret is null or length(v_secret)<32 then
    raise warning 'Worker Radar : configuration absente ou invalide';
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type','application/json','x-radar-secret',v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.radar_notification_declencher() from public, anon, authenticated;

select cron.schedule('encheck-radar-notifications', '* * * * *',
  'select public.radar_notification_declencher()');
select cron.alter_job(jobid, active := false)
  from cron.job where jobname='encheck-radar-notifications';
commit;
