-- BROUILLON NON DÉPLOYABLE. N'activer qu'après audit du worker, des sources,
-- de la sécurité, des droits d'administration et du suivi des réponses HTTP.
-- Aucun secret ni URL ne doit être stocké dans ce fichier ou dans Git.
begin;
-- Journal minimal : jamais de secret, corps, identifiant de salarié ou de paie.
-- Le lancement HTTP seul n'est PAS un succès ; pg_net répond de façon asynchrone.
create table public.encheck_notifications_heures_execution (
  id bigint generated always as identity primary key,
  demande_net_id bigint,
  lance_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_notifications_heures_execution enable row level security;
revoke all on public.encheck_notifications_heures_execution from public, anon, authenticated;
grant select on public.encheck_notifications_heures_execution to service_role;

-- Supervision du worker, distincte de la santé de chaque entreprise : un
-- HTTP 503 avec le résumé attendu signale une relève partielle joignable,
-- pas une panne globale. La file de l'entreprise en échec reste non saine.
-- Une réponse absente, erronée, ancienne ou mal formée ferme le circuit.
create function public.encheck_heures_execution_saine()
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public,net as $$
declare x record; v_corps jsonb; v_traites numeric; v_echecs numeric;
begin
  select e.lance_le, r.status_code, r.timed_out, r.error_msg, r.content into x
    from public.encheck_notifications_heures_execution e
    left join net._http_response r on r.id=e.demande_net_id
    order by e.id desc limit 1;
  if not found or x.lance_le < clock_timestamp() - interval '3 minutes'
     or x.lance_le > clock_timestamp() or x.status_code not in (200,503)
     or x.status_code is null or coalesce(x.timed_out,false) or x.error_msg is not null
     or x.content is null or length(x.content) > 512 then return false; end if;
  begin
    v_corps := x.content::jsonb;
    if jsonb_typeof(v_corps) is distinct from 'object' or jsonb_typeof(v_corps->'ok') is distinct from 'boolean'
       or jsonb_typeof(v_corps->'traites') is distinct from 'number' or jsonb_typeof(v_corps->'echecs') is distinct from 'number' then return false; end if;
    v_traites := (v_corps->>'traites')::numeric; v_echecs := (v_corps->>'echecs')::numeric;
    if v_traites < 0 or v_traites > 20 or v_traites <> trunc(v_traites)
       or v_echecs < 0 or v_echecs > v_traites or v_echecs <> trunc(v_echecs) then return false; end if;
    return (x.status_code = 200 and v_corps->>'ok' = 'true' and v_echecs = 0)
        or (x.status_code = 503 and v_corps->>'ok' = 'false' and v_echecs > 0);
  exception when others then return false; end;
end;
$$;
revoke all on function public.encheck_heures_execution_saine() from public, anon, authenticated;
grant execute on function public.encheck_heures_execution_saine() to service_role;

create function public.encheck_heures_declencher()
returns void language plpgsql security definer set search_path=pg_catalog,public,net as $$
declare v_url text; v_secret text; v_id bigint;
begin
  delete from public.encheck_notifications_heures_execution where lance_le < clock_timestamp() - interval '7 days';
  select valeur into v_url from public.encheck_parametres where cle='notifications_heures_url';
  select valeur into v_secret from public.encheck_parametres where cle='notifications_heures_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/notifications-heures$'
     or v_secret is null or length(v_secret)<32 then
    insert into public.encheck_notifications_heures_execution(demande_net_id) values(null);
    raise warning 'Notifications heures : configuration indisponible'; return;
  end if;
  v_id := net.http_post(url := v_url,
    headers := jsonb_build_object('Content-Type','application/json','x-notifications-secret',v_secret),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
  insert into public.encheck_notifications_heures_execution(demande_net_id) values(v_id);
end;
$$;
revoke all on function public.encheck_heures_declencher() from public, anon, authenticated;
-- Le cron doit rester inactif jusqu'à autorisation de mise en service.
select cron.schedule('encheck-notifications-heures', '* * * * *', 'select public.encheck_heures_declencher()');
select cron.alter_job(jobid, active := false) from cron.job where jobname='encheck-notifications-heures';
commit;
