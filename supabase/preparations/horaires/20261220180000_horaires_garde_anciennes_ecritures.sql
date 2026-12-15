-- Garde de coupure préparatoire. Les déclencheurs sont CRÉÉS DÉSACTIVÉS : tant
-- que les lecteurs et éditeurs historiques ne sont pas tous remplacés, les
-- activer casserait leur fonctionnement. À la bascule, l'activation doit être
-- atomique, couvrir tous les clients et être éprouvée sur une base de recette.
-- La garde est volontairement globale et sans échappatoire par paramètre de
-- session : une route SECURITY DEFINER ou un ancien client ne peut pas l'éviter.
begin;
create function public.encheck_horaires_ancienne_ecriture_interdite()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'La modification de cet horaire doit passer par le parcours historisé.' using errcode = '55000';
end $$;
revoke all on function public.encheck_horaires_ancienne_ecriture_interdite() from public, anon, authenticated;

create trigger encheck_garde_anciennes_affectations before insert or update or delete or truncate
on public.employee_schedules for each statement execute function public.encheck_horaires_ancienne_ecriture_interdite();
create trigger encheck_garde_anciens_modeles before insert or update or delete or truncate
on public.work_schedules for each statement execute function public.encheck_horaires_ancienne_ecriture_interdite();
alter table public.employee_schedules disable trigger encheck_garde_anciennes_affectations;
alter table public.work_schedules disable trigger encheck_garde_anciens_modeles;

-- Changer l'entreprise d'une personne peut déplacer son affectation historique
-- sans toucher à la table employee_schedules. Bloquer ce contournement jusqu'à
-- ce qu'un transfert historisé ait été conçu. Les suppressions en cascade de
-- lignes horaires sont déjà empêchées par les gardes de tables ci-dessus.
create function public.encheck_horaires_transfert_interdit()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if old.enterprise_id is distinct from new.enterprise_id and
     (exists (select 1 from public.employee_schedules s where s.employee_id = old.id)
      or exists (select 1 from public.encheck_horaire_affectation_version v where v.employee_id = old.id)) then
    raise exception 'Le transfert de cette personne nécessite un parcours historisé.' using errcode = '55000';
  end if;
  return new;
end $$;
revoke all on function public.encheck_horaires_transfert_interdit() from public, anon, authenticated;
create trigger encheck_garde_transfert_horaires before update of enterprise_id
on public.employees for each row execute function public.encheck_horaires_transfert_interdit();
alter table public.employees disable trigger encheck_garde_transfert_horaires;
commit;
