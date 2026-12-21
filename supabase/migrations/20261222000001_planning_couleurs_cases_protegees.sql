begin;

-- Une teinte propre à une date est visuelle : elle ne change ni la source
-- d'horaire ni les heures de paie. L'affectation reste entièrement protégée
-- pour toute autre modification, y compris la teinte générale de l'horaire.
-- Comparer la ligne entière après retrait des deux seules colonnes autorisées
-- évite aussi d'ouvrir une nouvelle colonne ajoutée ultérieurement par erreur.
drop trigger if exists encheck_planning_horaires_protection_guard_trg
  on public.employee_schedules;
drop trigger if exists encheck_planning_horaires_protection_guard_update_trg
  on public.employee_schedules;

create trigger encheck_planning_horaires_protection_guard_trg
  before insert or delete on public.employee_schedules
  for each row execute function public.encheck_planning_horaires_protection_guard();

create trigger encheck_planning_horaires_protection_guard_update_trg
  before update on public.employee_schedules
  for each row
  when (
    (to_jsonb(old) - 'custom_day_colors' - 'updated_at')
      is distinct from
    (to_jsonb(new) - 'custom_day_colors' - 'updated_at')
  )
  execute function public.encheck_planning_horaires_protection_guard();

-- Une simple couleur ne change pas la grille qui a été confirmée. Le trigger
-- conserve son invalidation pour toute autre modification de l'affectation.
drop trigger if exists encheck_planning_confirmation_affectation_invalider_trg
  on public.employee_schedules;
drop trigger if exists encheck_planning_confirmation_affectation_invalider_update_trg
  on public.employee_schedules;

create trigger encheck_planning_confirmation_affectation_invalider_trg
  after insert or delete on public.employee_schedules
  for each row execute function public.encheck_planning_confirmation_invalider_trigger();

create trigger encheck_planning_confirmation_affectation_invalider_update_trg
  after update on public.employee_schedules
  for each row
  when (
    (to_jsonb(old) - 'custom_day_colors' - 'updated_at')
      is distinct from
    (to_jsonb(new) - 'custom_day_colors' - 'updated_at')
  )
  execute function public.encheck_planning_confirmation_invalider_trigger();

commit;
