-- PROTOTYPE NON DÉPLOYÉ. Ces gardes sont créées DÉSACTIVÉES. Elles ne doivent
-- être activées qu'avec la bascule atomique de TOUS les lecteurs et écrivains,
-- y compris les clients Pointage et les fonctions SECURITY DEFINER existantes.
-- Elles ferment les anciennes écritures même sous un rôle privilégié ordinaire.
-- Un superutilisateur, un propriétaire qui désactive un trigger ou une
-- réplication configurée pour l'ignorer restent hors de cette garantie.
begin;
-- Marqueur privé : l'entreprise est protégée dès l'insertion, en même temps
-- que sa photographie initiale. Les autres entreprises restent sur l'ancien
-- parcours. Les clients ne peuvent ni lire ni modifier ce marqueur.
create table public.encheck_semaine_transition_prototype (
  enterprise_id uuid primary key, effet_le date not null,
  auteur_id uuid not null, enregistre_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_semaine_transition_prototype enable row level security;
revoke all on public.encheck_semaine_transition_prototype from public, anon, authenticated;
create policy encheck_transition_refuse_lecture on public.encheck_semaine_transition_prototype as restrictive for select to public using (false);
create policy encheck_transition_refuse_creation on public.encheck_semaine_transition_prototype as restrictive for insert to public with check (false);
create policy encheck_transition_refuse_modification on public.encheck_semaine_transition_prototype as restrictive for update to public using (false) with check (false);
create policy encheck_transition_refuse_suppression on public.encheck_semaine_transition_prototype as restrictive for delete to public using (false);
create trigger encheck_semaine_transition_immutable before update or delete or truncate on public.encheck_semaine_transition_prototype for each statement execute function public.encheck_semaine_prototype_immuable();

-- Contrôle OLD et NEW : un changement d'entreprise ou de personne ne peut
-- pas déplacer une écriture hors du périmètre protégé. Pour une suppression
-- en cascade, le parent peut déjà être absent ; la garde BEFORE DELETE sur
-- employees bloque auparavant la suppression d'une personne protégée.
create function public.encheck_semaine_ancienne_ecriture_interdite()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ancienne uuid; v_nouvelle uuid; v_old_emp uuid; v_new_emp uuid;
begin
  if tg_op='TRUNCATE' then
    if exists(select 1 from public.encheck_semaine_transition_prototype) then
      raise exception 'Ce planning doit être modifié par le parcours versionné.' using errcode='55000';
    end if;
    return null;
  end if;
  if tg_table_name='work_schedules' then
    if tg_op<>'INSERT' then v_ancienne:=old.enterprise_id; end if;
    if tg_op<>'DELETE' then v_nouvelle:=new.enterprise_id; end if;
  else
    if tg_op<>'INSERT' then v_old_emp:=old.employee_id; end if;
    if tg_op<>'DELETE' then v_new_emp:=new.employee_id; end if;
    if v_old_emp is not null then select enterprise_id into v_ancienne from public.employees where id=v_old_emp; end if;
    if v_new_emp is not null then select enterprise_id into v_nouvelle from public.employees where id=v_new_emp; end if;
    if tg_op<>'DELETE' and v_nouvelle is null then
      raise exception 'Personne indisponible pour le planning.' using errcode='55000';
    end if;
  end if;
  if exists(select 1 from public.encheck_semaine_transition_prototype where enterprise_id in (v_ancienne,v_nouvelle)) then
    raise exception 'Ce planning doit être modifié par le parcours versionné.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.encheck_semaine_ancienne_ecriture_interdite() from public, anon, authenticated;
create trigger encheck_semaine_anciennes_affectations before insert or update or delete
on public.employee_schedules for each row execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciens_modeles before insert or update or delete
on public.work_schedules for each row execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciennes_affectations_truncate before truncate
on public.employee_schedules for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciens_modeles_truncate before truncate
on public.work_schedules for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_personnes_truncate before truncate
on public.employees for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
alter table public.employees disable trigger encheck_semaine_personnes_truncate;
alter table public.employee_schedules disable trigger encheck_semaine_anciennes_affectations;
alter table public.work_schedules disable trigger encheck_semaine_anciens_modeles;
alter table public.employee_schedules disable trigger encheck_semaine_anciennes_affectations_truncate;
alter table public.work_schedules disable trigger encheck_semaine_anciens_modeles_truncate;

-- Un transfert modifie aussi l'interprétation des héritages, même si la
-- personne ne possède qu'une exception ou une affectation future versionnée.
-- On refuse cette opération jusqu'à la définition d'un transfert historisé.
create function public.encheck_semaine_transfert_interdit()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_change boolean;
begin
  if tg_op='DELETE' then v_change:=true; else v_change:=old.enterprise_id is distinct from new.enterprise_id; end if;
  if v_change and (
    exists(select 1 from public.encheck_semaine_transition_prototype where enterprise_id=old.enterprise_id or (tg_op='UPDATE' and enterprise_id=new.enterprise_id))
    or exists(select 1 from public.encheck_semaine_prototype v where v.employee_id=old.id)
    or exists(select 1 from public.encheck_exception_prototype x where x.employee_id=old.id)
  ) then raise exception 'Le transfert ou la suppression de cette personne nécessite un parcours historisé.' using errcode='55000'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.encheck_semaine_transfert_interdit() from public, anon, authenticated;
create trigger encheck_semaine_garde_transfert before update of enterprise_id
on public.employees for each row execute function public.encheck_semaine_transfert_interdit();
alter table public.employees disable trigger encheck_semaine_garde_transfert;
create trigger encheck_semaine_garde_suppression before delete
on public.employees for each row execute function public.encheck_semaine_transfert_interdit();
alter table public.employees disable trigger encheck_semaine_garde_suppression;
commit;
