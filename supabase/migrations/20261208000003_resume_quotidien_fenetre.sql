-- Période couverte : de 18 h la veille à 18 h le jour du résumé, en heure
-- locale. Les bornes sont calculées séparément : elles restent correctes aux
-- changements d'heure (23 ou 25 heures réelles entre deux résumés).
begin;
create or replace function public.encheck_resume_quotidien_fenetre(p_jour date, p_fuseau text)
returns table (debut timestamptz, fin timestamptz)
language plpgsql stable security invoker set search_path = pg_catalog as $$
begin
  if p_jour is null or p_fuseau is null or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_fuseau
  ) then raise exception 'Jour et fuseau IANA reconnus requis' using errcode='22023'; end if;
  return query select ((p_jour - 1) + time '18:00') at time zone p_fuseau,
                      (p_jour + time '18:00') at time zone p_fuseau;
end $$;
revoke all on function public.encheck_resume_quotidien_fenetre(date,text) from public, anon, authenticated;
grant execute on function public.encheck_resume_quotidien_fenetre(date,text) to service_role;
commit;
