-- Réglage isolé par entreprise. L'absence de ligne signifie « désactivé ».
-- Cette migration seule ne programme ni ne déclenche aucun courriel.
begin;
create table if not exists public.encheck_resume_quotidien_config (
  enterprise_id uuid primary key references public.enterprises(id) on delete cascade,
  resume_quotidien_actif boolean not null default false,
  modifie_le timestamptz not null default now()
);
alter table public.encheck_resume_quotidien_config enable row level security;
-- Les gardes globales exigent quatre politiques restrictives sur toute table.
-- Refus intégral des rôles personnalisés jusqu'à revue dédiée.
create policy encheck_custom_read on public.encheck_resume_quotidien_config as restrictive for select to authenticated
  using (public.encheck_custom_role_id() is null);
create policy encheck_custom_create on public.encheck_resume_quotidien_config as restrictive for insert to authenticated
  with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_update on public.encheck_resume_quotidien_config as restrictive for update to authenticated
  using (public.encheck_custom_role_id() is null) with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_delete on public.encheck_resume_quotidien_config as restrictive for delete to authenticated
  using (public.encheck_custom_role_id() is null);
revoke all on public.encheck_resume_quotidien_config from public, anon, authenticated;
grant select, insert on public.encheck_resume_quotidien_config to authenticated;
grant update (resume_quotidien_actif) on public.encheck_resume_quotidien_config to authenticated;
grant select on public.encheck_resume_quotidien_config to service_role;

-- Tout accès passe par la session administrateur, la MFA et un rattachement
-- actif. Les rôles personnalisés sont refusés tant qu'un droit spécifique
-- à cette option n'a pas été revu ; aucune élévation silencieuse de privilège.
drop policy if exists resume_quotidien_entreprise on public.encheck_resume_quotidien_config;
create policy resume_quotidien_entreprise on public.encheck_resume_quotidien_config
  for all to authenticated
  using (
    public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed()
    and public.encheck_custom_role_id() is null
    and public.admin_has_access_to_enterprise(enterprise_id)
  )
  with check (
    public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed()
    and public.encheck_custom_role_id() is null
    and public.admin_has_access_to_enterprise(enterprise_id)
  );

-- L'heure est posée par le serveur, pas par un champ envoyé par le navigateur.
create or replace function public.encheck_resume_quotidien_date()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  new.modifie_le := now();
  return new;
end $$;
revoke all on function public.encheck_resume_quotidien_date() from public, anon, authenticated;
drop trigger if exists resume_quotidien_date on public.encheck_resume_quotidien_config;
create trigger resume_quotidien_date before insert or update on public.encheck_resume_quotidien_config
  for each row execute function public.encheck_resume_quotidien_date();
commit;
