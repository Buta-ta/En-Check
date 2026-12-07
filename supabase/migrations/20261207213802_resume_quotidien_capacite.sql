-- Limite conservatrice uniquement pour les résumés : 100 réclamations sur 24 h
-- glissantes. Ce n'est PAS une mesure du quota global Brevo partagé avec les
-- autres courriels : leur utilisation peut encore saturer le compte.
begin;
alter table public.encheck_resume_quotidien_file add column reclame_le timestamptz;
create index resume_quotidien_reclame_le_idx on public.encheck_resume_quotidien_file (reclame_le) where reclame_le is not null;
create or replace function public.encheck_resume_quotidien_reclamer(p_limite integer)
returns setof public.encheck_resume_quotidien_file language plpgsql security invoker
set search_path = pg_catalog, public as $$
declare v_disponible integer;
begin
  if p_limite is null or p_limite < 1 or p_limite > 10 then
    raise exception 'Limite de 1 à 10 requise' using errcode = '22023';
  end if;
  -- Sérialise le calcul du plafond et la réservation entre invocations.
  perform pg_advisory_xact_lock(1177969237, 1);
  -- Ne pas envoyer un résumé obsolète plusieurs heures ou jours plus tard.
  update public.encheck_resume_quotidien_file set statut='annule', traite_le=now()
    where statut='attente' and cree_le < now() - interval '1 hour';
  select greatest(0, 100-count(*)::integer) into v_disponible
    from public.encheck_resume_quotidien_file where reclame_le > now()-interval '24 hours';
  return query with selection as (
    select f.id from public.encheck_resume_quotidien_file f
    where f.statut='attente' order by f.cree_le, f.id
    for update skip locked limit least(p_limite, v_disponible)
  )
  update public.encheck_resume_quotidien_file f set statut='en_cours', reclame_le=now(), traite_le=now()
  from selection where f.id=selection.id returning f.*;
end $$;
commit;
