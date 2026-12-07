-- File technique : aucune tâche planifiée ni envoi n'est activé ici.
-- Une reprise après résultat incertain exige une décision humaine : elle ne
-- doit jamais réexpédier aveuglément un courrier peut-être déjà accepté.
begin;
create table if not exists public.encheck_resume_quotidien_file (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  jour_local date not null,
  destinataire_type text not null check (destinataire_type in ('admin','employe')),
  destinataire_id uuid not null,
  statut text not null default 'attente' check (statut in ('attente','en_cours','accepte','echec','incertain','annule')),
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  unique (enterprise_id, jour_local, destinataire_type, destinataire_id)
);
alter table public.encheck_resume_quotidien_file enable row level security;
-- Les gardes globales exigent quatre politiques restrictives sur toute table.
-- Refus intégral des rôles personnalisés jusqu'à revue dédiée.
create policy encheck_custom_read on public.encheck_resume_quotidien_file as restrictive for select to authenticated
  using (public.encheck_custom_role_id() is null);
create policy encheck_custom_create on public.encheck_resume_quotidien_file as restrictive for insert to authenticated
  with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_update on public.encheck_resume_quotidien_file as restrictive for update to authenticated
  using (public.encheck_custom_role_id() is null) with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_delete on public.encheck_resume_quotidien_file as restrictive for delete to authenticated
  using (public.encheck_custom_role_id() is null);
revoke all on public.encheck_resume_quotidien_file from public, anon, authenticated;
grant select, insert, update on public.encheck_resume_quotidien_file to service_role;
grant usage, select on sequence public.encheck_resume_quotidien_file_id_seq to service_role;
create index if not exists resume_quotidien_file_attente_idx on public.encheck_resume_quotidien_file (cree_le, id) where statut = 'attente';

-- Borne stricte ; SKIP LOCKED évite que deux travailleurs réclament une ligne.
create or replace function public.encheck_resume_quotidien_reclamer(p_limite integer)
returns setof public.encheck_resume_quotidien_file language plpgsql security invoker
set search_path = pg_catalog, public as $$
begin
  if p_limite is null or p_limite < 1 or p_limite > 100 then
    raise exception 'Limite de 1 à 100 requise' using errcode = '22023';
  end if;
  return query with selection as (
    select f.id from public.encheck_resume_quotidien_file f
    where f.statut = 'attente'
    order by f.cree_le, f.id for update skip locked limit p_limite
  )
  update public.encheck_resume_quotidien_file f set statut = 'en_cours', traite_le = now()
  from selection where f.id = selection.id returning f.*;
end $$;
revoke all on function public.encheck_resume_quotidien_reclamer(integer) from public, anon, authenticated;
grant execute on function public.encheck_resume_quotidien_reclamer(integer) to service_role;
commit;
