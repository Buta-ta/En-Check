-- PREPARATION PRIVEE, NON DEPLOYABLE EN L'ETAT : les clients historiques et
-- la remise de paie ne prennent pas encore tous le même verrou. La fonction
-- reste donc toujours verrouillée et aucun grant client n'est accordé.
begin;
do $$ begin
 if current_setting('encheck.regles.preparation_autorisee',true) is distinct from 'oui' then
   raise exception 'Préparation désactivée : installation non autorisée.';
 end if;
end $$;

create table public.encheck_planning_corrections_journal_preparation (
 id bigint generated always as identity primary key,
 enterprise_id uuid not null references public.enterprises(id),
 employee_id uuid not null references public.employees(id),
 jour date not null,
 acteur uuid not null references public.admins(id),
 motif text,
 avant jsonb,
 apres jsonb not null,
 bulletin_protege boolean not null,
 modifie_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_planning_corrections_journal_preparation enable row level security;
revoke all on public.encheck_planning_corrections_journal_preparation from public, anon, authenticated;
revoke all on sequence public.encheck_planning_corrections_journal_preparation_id_seq from public, anon, authenticated;

-- Contrat de prélecture sans activation : ne pas déduire une autorisation
-- depuis les données de bulletin ou une date absente de cette réponse.
create function public.encheck_planning_correction_v1_preparer(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if p_enterprise is null or p_employee is null or p_jour is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Planning indisponible.' using errcode='42501';
 end if;
 return jsonb_build_object('protection_active',false);
end $$;
revoke all on function public.encheck_planning_correction_v1_preparer(uuid,uuid,date) from public,anon,authenticated;

create function public.encheck_planning_exception_corriger_v1(
 p_enterprise uuid, p_employee uuid, p_jour date, p_revision integer,
 p_etat text, p_horaire jsonb, p_motif text, p_confirmation boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_admin uuid; v_role text; v_fuseau text; v_today date; v_limite integer;
 v_old public.encheck_horaire_exception_datee%rowtype; v_protege boolean;
 v_debut time; v_fin time; v_pd time; v_pf time; v_span integer;
 v_avant jsonb; v_apres jsonb;
begin
 v_admin:=public.current_admin_id();
 select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
 if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Planning indisponible.' using errcode='42501';
 end if;
 if p_jour is null or p_revision is null or p_revision<0 or p_etat is null or p_etat not in ('travail','repos','entreprise') then
   raise exception 'Exception invalide.' using errcode='22023';
 end if;
 if p_motif is not null and length(p_motif)>1000 then raise exception 'Motif trop long.' using errcode='22023'; end if;
 if p_etat in ('repos','entreprise') then
   if p_horaire is not null and p_horaire <> 'null'::jsonb then raise exception 'Horaire inattendu.' using errcode='22023'; end if;
   p_horaire:=null;
 else
   if jsonb_typeof(p_horaire) is distinct from 'object'
      or coalesce(p_horaire->>'debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(p_horaire->>'fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or jsonb_typeof(p_horaire->'pause') is distinct from 'boolean' then raise exception 'Horaire incomplet.' using errcode='22023'; end if;
   v_debut:=(p_horaire->>'debut')::time; v_fin:=(p_horaire->>'fin')::time;
   v_span:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400);
   if v_span=0 then raise exception 'Début et fin identiques.' using errcode='22023'; end if;
   if (p_horaire->>'pause')::boolean then
     if coalesce(p_horaire->>'pause_debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(p_horaire->>'pause_fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pause incomplète.' using errcode='22023'; end if;
     v_pd:=(p_horaire->>'pause_debut')::time; v_pf:=(p_horaire->>'pause_fin')::time;
     if v_pd=v_pf or mod(extract(epoch from v_pd-v_debut)::integer+86400,86400)+mod(extract(epoch from v_pf-v_pd)::integer+86400,86400)>v_span then
       raise exception 'Pause hors service.' using errcode='22023';
     end if;
   elsif p_horaire ? 'pause_debut' or p_horaire ? 'pause_fin' then raise exception 'Pause désactivée incompatible.' using errcode='22023';
   end if;
 end if;
 -- VERROU_CORRECTION : aucune activation avant couverture de TOUS les parcours.
 if true then raise exception 'Correction datée non activée.' using errcode='55000'; end if;
 -- Le contrôle entreprise ne prouve pas le périmètre individuel d'un manager.
 -- Refus conservateur même dans les simulations déverrouillées : remplacer
 -- uniquement après définition et vérification serveur du rattachement réel.
 if v_role='manager' then raise exception 'Périmètre du manager non vérifié.' using errcode='42501'; end if;
 select e.timezone into v_fuseau from public.enterprises e where e.id=p_enterprise and e.module_planning is true;
 if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then raise exception 'Fuseau indisponible.' using errcode='22023'; end if;
 v_today:=(clock_timestamp() at time zone v_fuseau)::date;
 -- Même verrou que le prototype de réglage ; le verrou salarié doit aussi être
 -- pris par tous les chemins de paie avant toute activation réelle.
 perform pg_advisory_xact_lock(hashtextextended('planning-regles:'||p_enterprise::text,0));
 select r.delai_jours into v_limite from public.encheck_planning_regles_preparation r where r.enterprise_id=p_enterprise;
 v_limite:=coalesce(v_limite,7);
 if v_limite not in (7,30) or v_today-p_jour>v_limite then raise exception 'Date hors limite.' using errcode='22023'; end if;
 if p_jour<v_today and (p_motif is null or btrim(p_motif)='') then raise exception 'Motif requis.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
 -- Les preuves préparées et les bulletins historiques connus sont pris en
 -- compte en simulation. L'application réelle ne crée pas encore ces preuves.
 if exists(select 1 from public.employee_payslips s where s.enterprise_id=p_enterprise and s.employee_id=p_employee
           and (s.period_start is null or s.period_end is null or s.period_start>s.period_end)) then
   raise exception 'Statut du bulletin indisponible.' using errcode='55000';
 end if;
 select (exists(select 1 from public.employee_payslips s where s.enterprise_id=p_enterprise and s.employee_id=p_employee and p_jour between s.period_start and s.period_end)
   or exists(select 1 from public.encheck_bulletin_etabli_preparation b where b.enterprise_id=p_enterprise and b.employee_id=p_employee and p_jour between b.period_start and b.period_end)
   or public.encheck_archive_bulletin_couvre_preparation(p_enterprise,p_employee,p_jour,p_jour)) into v_protege;
 if v_protege and (v_role not in ('admin','super_admin') or public.encheck_custom_role_id() is not null) then raise exception 'Administrateur requis.' using errcode='42501'; end if;
 if v_protege and (p_motif is null or btrim(p_motif)='' or p_confirmation is distinct from true) then raise exception 'Motif et confirmation requis.' using errcode='22023'; end if;
 select * into v_old from public.encheck_horaire_exception_datee where enterprise_id=p_enterprise and employee_id=p_employee and date_travail=p_jour for update;
 if coalesce(v_old.revision,0) <> p_revision then raise exception 'Exception modifiée ailleurs.' using errcode='40001'; end if;
 v_avant:=case when v_old.revision is null then null else jsonb_build_object('etat',v_old.etat,'horaire',v_old.horaire,'revision',v_old.revision) end;
 v_apres:=jsonb_build_object('etat',p_etat,'horaire',p_horaire,'revision',p_revision+1);
 insert into public.encheck_horaire_exception_datee(enterprise_id,employee_id,date_travail,etat,horaire,revision,modifie_par)
 values(p_enterprise,p_employee,p_jour,p_etat,p_horaire,p_revision+1,v_admin)
 on conflict(enterprise_id,employee_id,date_travail) do update set etat=excluded.etat,horaire=excluded.horaire,revision=excluded.revision,modifie_par=excluded.modifie_par,modifie_le=clock_timestamp();
 insert into public.encheck_planning_corrections_journal_preparation(enterprise_id,employee_id,jour,acteur,motif,avant,apres,bulletin_protege)
 values(p_enterprise,p_employee,p_jour,v_admin,nullif(btrim(p_motif),''),v_avant,v_apres,v_protege);
 return jsonb_build_object('date',p_jour,'revision',p_revision+1,'enregistre',true);
end $$;
revoke all on function public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean) from public,anon,authenticated;
commit;
