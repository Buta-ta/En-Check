// Le planning réel d'un employé sur une semaine, lu comme le calendrier le lit.
// Même résolution de case que la page Planning (resoudreCaseEmploye). Seules les
// données partagées entrent : les brouillons stockés dans le navigateur ne sont
// pas visibles d'ailleurs, et la barre le dit quand une case vient d'un brouillon.
import { supabase } from '../lib/supabase'
import HolidayService from './holidayService'
import { indexerFeriesPlanning } from './planningFeries'
import { chargerExceptionsHoraireDatees } from './exceptionsHoraireDatees'
import { resoudreCaseEmploye } from '../components/planning/resolutionCase'
import { getMotifConfig } from '../constants/motifsAbsence'

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

/** Lundi → dimanche de la semaine contenant `reference` (date locale). */
export function bornesSemaine(reference = new Date()) {
  const d = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate())
  const jour = d.getDay() || 7
  d.setDate(d.getDate() - (jour - 1))
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const dates = Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d)
    x.setDate(d.getDate() + i)
    return iso(x)
  })
  return { debut: dates[0], fin: dates[6], dates }
}

/**
 * Lit la semaine d'un employé. Renvoie { employe, jours:[{date, libelle, shift, ferie}] }
 * ou lève une erreur : une lecture incomplète n'est jamais affichée comme « repos ».
 */
export async function chargerPlanningEmployeSemaine(employeId, reference = new Date()) {
  const { debut, fin, dates } = bornesSemaine(reference)

  const { data: employe, error: erreurEmploye } = await supabase
    .from('employees')
    .select('id, enterprise_id, first_name, last_name, matricule, enterprises!employees_enterprise_id_fkey(module_planning)')
    .eq('id', employeId)
    .maybeSingle()
  if (erreurEmploye) throw erreurEmploye
  if (!employe) throw new Error('Employé introuvable')

  const [esRes, plansRes, absRes, feriesRes, exceptions] = await Promise.all([
    supabase.from('employee_schedules')
      .select('*, employees(id, first_name, last_name, matricule, enterprise_id, department, position, photo_url), work_schedules(*)')
      .eq('employee_id', employe.id)
      .eq('is_active', true),
    supabase.from('work_schedules')
      .select('*')
      .eq('enterprise_id', employe.enterprise_id)
      .eq('is_active', true),
    supabase.from('absences')
      .select('id, employee_id, enterprise_id, start_date, end_date, reason, status')
      .eq('employee_id', employe.id)
      .lte('start_date', fin)
      .gte('end_date', debut),
    HolidayService.getHolidaysForRange(employe.enterprise_id, debut, fin, { strict: true }),
    chargerExceptionsHoraireDatees(supabase, [{ id: employe.id, enterprise_id: employe.enterprise_id }], debut, fin),
  ])
  if (esRes.error) throw esRes.error
  if (plansRes.error) throw plansRes.error
  if (absRes.error) throw absRes.error
  if (!Array.isArray(feriesRes)) throw new Error('La liste des jours fériés reçue est invalide.')

  const ferieParDate = indexerFeriesPlanning(feriesRes).parDate
  const personne = exceptions?.parEmploye?.[employe.id]
  const exceptionsHoraires = {
    statut: personne?.statut === 'disponible' ? 'disponible' : 'indisponible',
    parEmploye: { [employe.id]: personne },
  }

  const ctx = {
    getHolidayMap: () => ferieParDate,
    dayOverrides: {},
    employeeSchedules: esRes.data || [],
    exceptionsHoraires,
    semaineVersionneeInterne: false,
    lecturesTransition: { etat: 'indisponible' },
    isPlanningModuleEnabled: (e) => e?.enterprises?.module_planning !== false,
    absences: absRes.data || [],
    motifDe: (absence) => getMotifConfig(absence?.reason),
    plannings: plansRes.data || [],
  }

  const jours = dates.map((date, idx) => {
    const dayItem = { dateStr: date, dayNum: idx + 1 }
    const shift = resoudreCaseEmploye(employe, dayItem, ctx)
    const ferie = ferieParDate.get(date) || null
    return {
      date,
      libelle: JOURS[idx],
      shift,
      ferie: ferie ? (ferie.name || ferie.nom || 'Jour férié') : null,
    }
  })

  return { employe, debut, fin, jours }
}
