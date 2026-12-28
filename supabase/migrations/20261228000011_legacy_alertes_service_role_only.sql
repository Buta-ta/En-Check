-- Les anciens détecteurs d'assiduité ont été découverts déployés uniquement
-- en base distante. Ils sont SECURITY DEFINER et ne vérifient pas eux-mêmes
-- le rôle/MFA/périmètre. Ils ne doivent plus être déclenchables par le client.
begin;

do $$
declare v_signature text;
begin
  foreach v_signature in array array[
    'public.encheck_alertes_scan(uuid)',
    'public.encheck_signaux_controler(uuid,date,boolean)',
    'public.encheck_signaux_apercu(uuid)',
    'public.encheck_alerte_poser(uuid,uuid,date,text,text,text,text,uuid,text)'
  ] loop
    if to_regprocedure(v_signature) is not null then
      execute format('revoke all on function %s from public, anon, authenticated',v_signature);
      execute format('grant execute on function %s to service_role',v_signature);
    end if;
  end loop;
end $$;

-- Transitional server runner for the existing legacy assiduity producer.
-- Dynamic invocation lets a clean environment without that historical RPC
-- safely no-op; it never accepts enterprise IDs from a client.
create or replace function public.encheck_signaux_controler_toutes_entreprises()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_enterprise record; v_count integer:=0; v_total integer:=0;
begin
  if to_regprocedure('public.encheck_signaux_controler(uuid,date,boolean)') is null then
    return 0;
  end if;
  for v_enterprise in execute 'select id from public.enterprises where is_active is true order by id' loop
    execute 'select public.encheck_signaux_controler($1,null::date,false)'
      into v_count using v_enterprise.id;
    v_total:=v_total+coalesce(v_count,0);
  end loop;
  return v_total;
end;
$$;
revoke all on function public.encheck_signaux_controler_toutes_entreprises() from public,anon,authenticated;
grant execute on function public.encheck_signaux_controler_toutes_entreprises() to service_role;

-- Server-side replacement for the browser-triggered weekly assiduity scan.
do $$
begin
  if to_regclass('cron.job') is not null and has_table_privilege(current_user,'cron.job','select') then
    begin
      if exists(select 1 from cron.job where jobname='encheck-signaux-assiduite') then
        perform cron.unschedule('encheck-signaux-assiduite');
      end if;
      perform cron.schedule('encheck-signaux-assiduite','*/10 * * * *',
        'select public.encheck_signaux_controler_toutes_entreprises()');
      perform cron.alter_job((select jobid from cron.job where jobname='encheck-signaux-assiduite'),active:=false);
    exception when others then
      raise notice 'Planification du scan assiduité refusée (%) : la planification doit être faite depuis Database → Jobs.',SQLERRM;
    end;
  else
    raise notice 'pg_cron absent ou non lisible : planifier encheck-signaux-assiduite manuellement (*/10 * * * *).';
  end if;
end $$;
commit;
