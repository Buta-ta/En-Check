-- PREPARATION PRIVEE NON DEPLOYABLE : aucun client, aucune remise de paie,
-- aucune validation des calculs existants n'est raccordée à cette ébauche.
-- Ne pas retirer le verrou et ne pas installer sur une base réelle.
begin;
do $$ begin
 if current_setting('encheck.regles.preparation_autorisee',true) is distinct from 'oui' then
   raise exception 'Préparation désactivée : installation non autorisée.';
 end if;
end $$;
create table public.encheck_bulletin_etabli_preparation (
 id bigint generated always as identity primary key,
 enterprise_id uuid not null references public.enterprises(id),
 employee_id uuid not null references public.employees(id),
 period_start date not null,
 period_end date not null,
 photographie jsonb not null,
 etabli_par uuid not null references public.admins(id),
 etabli_le timestamptz not null default clock_timestamp(),
 check(period_start<=period_end),
 unique(enterprise_id,employee_id,period_start,period_end)
);
alter table public.encheck_bulletin_etabli_preparation enable row level security;
revoke all on public.encheck_bulletin_etabli_preparation from public,anon,authenticated;
revoke all on sequence public.encheck_bulletin_etabli_preparation_id_seq from public,anon,authenticated;
create function public.encheck_bulletin_etabli_preparation_immuable() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin raise exception 'Bulletin établi immuable : rectification distincte requise.' using errcode='55000'; end $$;
create trigger encheck_bulletin_etabli_preparation_immuable before update or delete on public.encheck_bulletin_etabli_preparation for each row execute function public.encheck_bulletin_etabli_preparation_immuable();
revoke all on function public.encheck_bulletin_etabli_preparation_immuable() from public,anon,authenticated;

-- Lecture conservatrice des archives fictivement raccordées. Toute archive
-- dont l'identité est illisible bloque plutôt que d'être traitée comme absente.
-- Recherche exhaustive volontairement non optimisée : ne pas installer en prod.
create function public.encheck_archive_bulletin_couvre_preparation(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_ligne jsonb; v_debut date; v_fin date;
begin
 for v_ligne in select a.ligne from public.employee_payslips_archive a loop
   if jsonb_typeof(v_ligne) is distinct from 'object'
      or coalesce(v_ligne->>'enterprise_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(v_ligne->>'employee_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
     raise exception 'Archive bulletin illisible.' using errcode='55000';
   end if;
   if (v_ligne->>'enterprise_id')::uuid=p_enterprise and (v_ligne->>'employee_id')::uuid=p_employee then
     begin
       if coalesce(v_ligne->>'period_start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          or coalesce(v_ligne->>'period_end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
         raise exception 'Archive bulletin illisible.' using errcode='55000';
       end if;
       v_debut:=(v_ligne->>'period_start')::date; v_fin:=(v_ligne->>'period_end')::date;
     exception when invalid_datetime_format or datetime_field_overflow then
       raise exception 'Archive bulletin illisible.' using errcode='55000';
     end;
     if v_debut>v_fin then raise exception 'Archive bulletin illisible.' using errcode='55000'; end if;
     if v_debut<=p_fin and v_fin>=p_debut then return true; end if;
   end if;
 end loop;
 return false;
end $$;
revoke all on function public.encheck_archive_bulletin_couvre_preparation(uuid,uuid,date,date) from public,anon,authenticated;

create function public.encheck_paie_etablir_bulletin_v1(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_photographie jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid; v_id bigint;
begin
 v_admin:=public.current_admin_id();
 if v_admin is null or p_enterprise is null or p_employee is null
   or public.encheck_admin_channel_allowed() is not true
   or public.encheck_mfa_access_allowed() is not true
   or public.admin_has_access_to_enterprise(p_enterprise) is not true
   or (public.encheck_custom_role_id() is not null and public.encheck_custom_has_permission('payroll','create',p_enterprise) is not true)
   or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Établissement indisponible.' using errcode='42501';
 end if;
 if p_debut is null or p_fin is null or p_fin<p_debut or jsonb_typeof(p_photographie) is distinct from 'object'
    or p_photographie='{}'::jsonb or octet_length(p_photographie::text)>1048576 then
   raise exception 'Bulletin invalide.' using errcode='22023';
 end if;
 -- VERROU_ETABLISSEMENT : aucun calcul client n'est encore validé ici ; le
 -- verrou commun avec la remise historique n'existe pas encore.
 if true then raise exception 'Établissement non activé.' using errcode='55000'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
 -- Une période déjà couverte ne peut pas être recréée sous d'autres bornes.
 -- Les parcours historiques ne partagent pas encore ce verrou : ce contrôle
 -- est une simulation supplémentaire, pas un motif pour activer la fonction.
 if exists(select 1 from public.employee_payslips s where s.enterprise_id=p_enterprise and s.employee_id=p_employee
   and (s.period_start is null or s.period_end is null or s.period_start>s.period_end)) then
   raise exception 'Statut du bulletin indisponible.' using errcode='55000';
 end if;
 if exists(select 1 from public.encheck_bulletin_etabli_preparation b where b.enterprise_id=p_enterprise and b.employee_id=p_employee
   and b.period_start<=p_fin and b.period_end>=p_debut)
   or exists(select 1 from public.employee_payslips s where s.enterprise_id=p_enterprise and s.employee_id=p_employee
   and s.period_start<=p_fin and s.period_end>=p_debut)
   or public.encheck_archive_bulletin_couvre_preparation(p_enterprise,p_employee,p_debut,p_fin) then
   raise exception 'Période déjà couverte par un bulletin.' using errcode='23505';
 end if;
 insert into public.encheck_bulletin_etabli_preparation(enterprise_id,employee_id,period_start,period_end,photographie,etabli_par)
 values(p_enterprise,p_employee,p_debut,p_fin,p_photographie,v_admin) returning id into v_id;
 return jsonb_build_object('id',v_id,'etabli',true);
end $$;
revoke all on function public.encheck_paie_etablir_bulletin_v1(uuid,uuid,date,date,jsonb) from public,anon,authenticated;
commit;
