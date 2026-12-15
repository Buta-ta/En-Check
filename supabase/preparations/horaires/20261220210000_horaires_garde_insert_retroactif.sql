-- Complément préparatoire : même un chemin d'insertion privilégié ne doit pas
-- ajouter une version déjà entrée en vigueur. Ce contrôle ne remplace ni les
-- droits, ni la sérialisation, ni la bascule des lecteurs et anciens écrivains.
begin;
create function public.encheck_horaire_interdire_insertion_passee()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text;
begin
  select e.timezone into v_tz from public.enterprises e where e.id=new.enterprise_id;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Fuseau de l’entreprise indisponible.' using errcode='22023';
  end if;
  if new.effet_le is null or new.effet_le <= (clock_timestamp() at time zone v_tz)::date then
    raise exception 'La date d’effet doit être future.' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function public.encheck_horaire_interdire_insertion_passee() from public, anon, authenticated;
create trigger encheck_futur_modele before insert on public.encheck_horaire_modele_version
for each row execute function public.encheck_horaire_interdire_insertion_passee();
create trigger encheck_futur_general before insert on public.encheck_horaire_general_version
for each row execute function public.encheck_horaire_interdire_insertion_passee();
create trigger encheck_futur_affectation before insert on public.encheck_horaire_affectation_version
for each row execute function public.encheck_horaire_interdire_insertion_passee();
-- Nouvelle vérification à la fin de la transaction si le contrôle différé n'a
-- pas été explicitement anticipé. Les seuls écrivains autorisés devront rester
-- privés et ne pas modifier le mode de contrainte de la transaction.
create constraint trigger encheck_futur_commit_modele after insert on public.encheck_horaire_modele_version
 deferrable initially deferred for each row execute function public.encheck_horaire_interdire_insertion_passee();
create constraint trigger encheck_futur_commit_general after insert on public.encheck_horaire_general_version
 deferrable initially deferred for each row execute function public.encheck_horaire_interdire_insertion_passee();
create constraint trigger encheck_futur_commit_affectation after insert on public.encheck_horaire_affectation_version
 deferrable initially deferred for each row execute function public.encheck_horaire_interdire_insertion_passee();
commit;
