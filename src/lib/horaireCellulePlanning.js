import { construirePlanningsParJour } from '../services/hoursCalculator'
import { semaineVide, validerSemaine } from '../components/planning/preparation/semaine'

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

// Interface de transition pour la grille. L'appelant fournit la lecture
// bornée et autorisée du serveur ; jamais de repli sur les tables courantes
// pour une journée versionnée, même si elle est inconnue ou mal formée.
// Le rendu et les actions de la grille ne sont pas encore raccordés à cette
// interface : une case versionnée ne doit pas appeler les anciens écrivains.
export function horaireCelluleTransition(args, lecture) {
  if (lecture?.systeme === 'ancien') return { etat: 'ancien', shift: horaireCellulePlanning(args) }
  if (lecture?.systeme !== 'versionne') return { etat: 'indisponible' }
  const h = lecture.horaire
  if (h?.etat === 'inconnu') return { etat: 'inconnu' }
  if (!['general', 'modele', 'personnel', 'exception'].includes(h?.source)) return { etat: 'indisponible' }
  if (h.etat === 'repos') return { etat: 'repos', source: h.source, ...(h.revision ? { revision: h.revision } : {}) }
  if (h.etat !== 'connu') return { etat: 'indisponible' }
  const date = args?.date
  const d = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null
  if (!d || !Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== date) return { etat: 'indisponible' }
  const jour = d.getUTCDay() || 7, p = h.plan
  if (!p || !Array.isArray(p.work_days) || p.work_days.length !== 1 || p.work_days[0] !== jour || typeof p.has_break !== 'boolean') return { etat: 'indisponible' }
  const semaine = semaineVide()
  semaine[jour - 1] = { jour, actif: true, debut: p.start_time, fin: p.end_time, pause: p.has_break, pauseDebut: p.break_start, pauseFin: p.break_end }
  if (validerSemaine(semaine).length || (!p.has_break && (p.break_start != null || p.break_end != null))) return { etat: 'indisponible' }
  const nuit = p.start_time >= '19:00' || p.end_time <= '07:00'
  const source = h.source === 'general' ? 'default' : h.source === 'modele' ? 'assigned_schedule' : 'custom'
  return { etat: 'horaire', shift: {
    start_time: p.start_time, end_time: p.end_time, has_break: p.has_break,
    break_start: p.has_break ? p.break_start : null, break_end: p.has_break ? p.break_end : null,
    variant: source === 'default' ? 'standard' : nuit ? 'nuit' : p.start_time >= '13:00' ? 'garde' : 'standard',
    name: h.source === 'exception' ? 'Exception du jour' : source === 'default' ? 'Planning général' : source === 'assigned_schedule' ? 'Modèle entreprise' : 'Horaire personnalisé',
    source, color: args.teinte, versionne: true, ...(h.revision ? { revision: h.revision } : {}),
  } }
}
