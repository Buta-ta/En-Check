import { construirePlanningsParJour } from '../services/hoursCalculator'

// Résolution de l'horaire de base uniquement. Les absences, jours fériés et
// dérogations locales restent à traiter avant l'appel de cette fonction.
export function horaireCellulePlanning({ employee, affectation, modeles, date, teinte }) {
  const grilles = (modeles || []).filter(p => p.enterprise_id === employee.enterprise_id)
  // La ligne mise à jour localement peut encore contenir une ancienne jointure.
  // L'identifiant enregistré et le catalogue de l'entreprise font autorité.
  const jointure = affectation?.work_schedules
  const modele = affectation?.schedule_id
    ? grilles.find(p => p.id === affectation.schedule_id) ||
      (jointure?.id === affectation.schedule_id && jointure.enterprise_id === employee.enterprise_id ? jointure : null)
    : null
  if (affectation?.is_active !== false && affectation?.use_custom_hours &&
      (!affectation.custom_start_time || !affectation.custom_end_time || !Array.isArray(affectation.custom_work_days))) return null
  if (affectation && affectation.is_active !== false && !affectation.use_custom_hours && affectation.schedule_id && !modele) return null
  const ligne = affectation ? { ...affectation, work_schedules: modele || null } : null
  const plan = construirePlanningsParJour({
    affectations: ligne ? [ligne] : [], grilles: grilles.filter(p => p.is_default === true),
    startDate: date, endDate: date, onlyScheduledWorkdays: true,
  })[date]
  if (!plan) return null
  const st = plan.start_time.slice(0, 5)
  const et = plan.end_time.slice(0, 5)
  const isNight = st >= '19:00' || et <= '07:00'
  const isGarde = st >= '13:00' && !isNight
  const source = plan.sourcePlanning === 'personnalise' ? 'custom'
    : plan.sourcePlanning === 'affecte' ? 'assigned_schedule' : 'default'
  return {
    start_time: st, end_time: et, has_break: plan.has_break,
    break_start: plan.break_start ? plan.break_start.slice(0, 5) : null,
    break_end: plan.break_end ? plan.break_end.slice(0, 5) : null,
    variant: source === 'default' ? 'standard' : isNight ? 'nuit' : isGarde ? 'garde' : 'standard',
    name: plan.grilleNom || (source === 'custom' ? 'Horaire personnalisé' : 'Modèle entreprise'),
    source, schedule_id: source === 'custom' ? undefined : plan.grilleId,
    esRow: source === 'default' ? undefined : affectation,
    color: teinte,
  }
}
