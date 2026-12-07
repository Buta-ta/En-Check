-- Adresse distincte de l'identifiant de connexion. Aucune donnée accessible au client directement.
begin;
create table public.encheck_adresse_resume (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  user_id uuid not null,
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  email text not null,
  confirmed_at timestamptz,
  token_hash text,
  expire_le timestamptz,
  demande_le timestamptz not null default now()
);
alter table public.encheck_adresse_resume enable row level security;
create policy encheck_custom_read on public.encheck_adresse_resume as restrictive for select to authenticated using (public.encheck_custom_role_id() is null);
create policy encheck_custom_create on public.encheck_adresse_resume as restrictive for insert to authenticated with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_update on public.encheck_adresse_resume as restrictive for update to authenticated using (public.encheck_custom_role_id() is null) with check (public.encheck_custom_role_id() is null);
create policy encheck_custom_delete on public.encheck_adresse_resume as restrictive for delete to authenticated using (public.encheck_custom_role_id() is null);
revoke all on public.encheck_adresse_resume from public, anon, authenticated;
grant select, update on public.encheck_adresse_resume to service_role;

-- Une seule demande toutes les dix minutes par fiche, même en cas d'appels concurrents.
create function public.encheck_adresse_resume_demander(p_employee uuid, p_user uuid, p_entreprise uuid, p_email text, p_hash text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if p_hash !~ '^[0-9a-f]{64}$' or length(p_email) > 254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then return false; end if;
  if not exists (select 1 from public.employees where id=p_employee and user_id=p_user and enterprise_id=p_entreprise and is_active=true) then return false; end if;
  insert into public.encheck_adresse_resume(employee_id,user_id,enterprise_id,email,token_hash,expire_le,demande_le)
  values(p_employee,p_user,p_entreprise,p_email,p_hash,now()+interval '30 minutes',now())
  on conflict(employee_id) do update set user_id=excluded.user_id, enterprise_id=excluded.enterprise_id,
    email=excluded.email, confirmed_at=null, token_hash=excluded.token_hash, expire_le=excluded.expire_le, demande_le=excluded.demande_le
  where encheck_adresse_resume.demande_le <= now()-interval '10 minutes';
  return found;
end $$;
create function public.encheck_adresse_resume_confirmer(p_user uuid, p_hash text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.encheck_adresse_resume a set confirmed_at=now(), token_hash=null, expire_le=null
  where a.user_id=p_user and a.token_hash=p_hash and a.expire_le > now() and a.confirmed_at is null
    and exists (select 1 from public.employees e where e.id=a.employee_id and e.user_id=a.user_id and e.enterprise_id=a.enterprise_id and e.is_active=true);
  return found;
end $$;
revoke all on function public.encheck_adresse_resume_demander(uuid,uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.encheck_adresse_resume_confirmer(uuid,text) from public, anon, authenticated;
grant execute on function public.encheck_adresse_resume_demander(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.encheck_adresse_resume_confirmer(uuid,text) to service_role;
commit;
