-- Choix documentaire indépendant des champs de paie et sans modification des bulletins.
begin;
create table public.enterprise_convention_profiles (
 id uuid primary key default gen_random_uuid(),
 enterprise_id uuid not null references public.enterprises(id),
 country_code text not null,
 profile_type text not null check (profile_type in ('catalogue','autre','personnalise')),
 convention_name text not null check (length(trim(convention_name)) between 1 and 255),
 catalogue_key text,
 model_key text,
 custom_terms text check (custom_terms is null or length(custom_terms) <= 4000),
 created_at timestamptz not null default now(),
 created_by uuid not null default public.current_admin_id(),
 check ((profile_type='catalogue' and catalogue_key is not null and model_key is null and custom_terms is null)
     or (profile_type='autre' and catalogue_key is null and model_key is null and custom_terms is null)
     or (profile_type='personnalise' and catalogue_key is null))
);
create index enterprise_convention_profiles_latest on public.enterprise_convention_profiles(enterprise_id,created_at desc,id desc);
alter table public.enterprise_convention_profiles enable row level security;
revoke all on public.enterprise_convention_profiles from public, anon, authenticated;
grant select on public.enterprise_convention_profiles to authenticated;
grant insert (enterprise_id,profile_type,convention_name,catalogue_key,model_key,custom_terms) on public.enterprise_convention_profiles to authenticated;
create function public.encheck_stamp_convention_profile() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 select e.country_code into new.country_code from public.enterprises e where e.id=new.enterprise_id;
 if new.country_code is null or new.country_code='' then raise exception 'Renseignez le pays de l’entreprise avant de choisir un profil.'; end if;
 if new.profile_type='catalogue' and (new.country_code <> 'BJ' or new.catalogue_key <> 'bj-cct-2005' or new.convention_name <> 'Convention collective générale du travail') then raise exception 'Convention non disponible pour ce pays.'; end if;
 if new.model_key is not null and (new.country_code <> 'BJ' or new.model_key not in ('bj-cct-2005','bj-absu-2014')) then raise exception 'Modèle non disponible pour ce pays.'; end if;
 new.created_by := public.current_admin_id();
 if new.created_by is null then raise exception 'Session administrateur requise' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function public.encheck_stamp_convention_profile() from public, anon, authenticated;
create trigger convention_profile_stamp before insert on public.enterprise_convention_profiles for each row execute function public.encheck_stamp_convention_profile();
create policy convention_profile_mfa on public.enterprise_convention_profiles as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_profile_read on public.enterprise_convention_profiles for select to authenticated using (
 public.current_admin_id() is not null and public.admin_has_access_to_enterprise(enterprise_id)
 and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',enterprise_id)));
create policy convention_profile_insert on public.enterprise_convention_profiles for insert to authenticated with check (
 public.current_admin_id() is not null and public.admin_has_access_to_enterprise(enterprise_id)
 and (public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',enterprise_id) and public.encheck_custom_has_permission('employees','update',enterprise_id))));
comment on table public.enterprise_convention_profiles is 'Déclarations documentaires successives, sans validation juridique ni effet sur la paie.';
commit;
