import { calculerDureeSecondes } from './timezoneUtils'
import { lundiDeLaSemaine, dimancheDeLaSemaine } from '../lib/cumulSemaineParJour'

// Calendar periods only: each day's overtime still goes through FeatureService.
export function overtimePeriod(dateStr, mode = 'daily') {
  const start = new Date(`${dateStr}T12:00:00Z`)
  if (!Number.isFinite(start.getTime())) return []
  if (mode === 'weekly')
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
  if (mode === 'monthly') start.setUTCDate(1)
  const month = start.getUTCMonth()
  const dates = []
  const count = mode === 'daily' ? 1 : mode === 'weekly' ? 7 : 31
  for (let i = 0; i < count; i++) {
    if (mode === 'monthly' && start.getUTCMonth() !== month) break
    dates.push(start.toISOString().slice(0, 10))
    start.setUTCDate(start.getUTCDate() + 1)
  }
  return dates
}

/**
 * An exception datée « retiré » enlève l'affectation pour ce jour : elle ne
 * signifie pas que la journée est un repos contractuel. Le moteur historique
 * reçoit toutefois une grille vide et renvoie `employee_non_work_day` avec un
 * seuil de zéro. La page doit suspendre ces majorations plutôt que les valider.
 */
export function doitSuspendreCalculSansPlanning({
  overtime,
  employeeSchedule,
  employee,
  exceptionJour,
  holiday = false,
}) {
  if (holiday) return false
  const source = overtime?.thresholdSource
  const joursPlanifies = employeeSchedule?.use_custom_hours
    ? employeeSchedule.custom_work_days
    : employeeSchedule?.work_schedules?.work_days

  return (
    (source === 'employee_non_work_day' && exceptionJour?.etat === 'retire')
    || (source === 'employee_non_work_day'
      && Array.isArray(joursPlanifies) && joursPlanifies.length === 0
      && !exceptionJour)
    || (Number(overtime?.contractualSeconds) === 0
      && !employeeSchedule && !overtime?.appliedSchedule)
    || (source === 'non_work_day'
      && employee?.enterprises?.module_planning !== true
      && !employeeSchedule)
  )
}

export function overtimeEmployees(rows) {
  const employees = new Map()
  for (const row of rows) {
    const id = row.employee.id
    if (!employees.has(id))
      employees.set(id, {
        employee: row.employee,
        worked: 0,
        overtime: 0,
        days: [],
      })
    const item = employees.get(id)
    item.worked += row.totalSecondes || 0
    item.overtime += row.overtime.totalOvertimeSeconds || 0
    item.days.push(row)
  }
  return [...employees.values()].sort((a, b) => b.overtime - a.overtime)
}

// Une semaine appartient à un salarié : les heures de deux personnes ne
// franchissent jamais ensemble son seuil. La couverture vient des dates
// chargées, pas des jours pointés (un jour sans pointage peut être chargé).
export function semainesEmploye(jours = [], dates = []) {
  const groupes = new Map()
  for (const jour of jours) {
    const lundi = lundiDeLaSemaine(jour.dateStr)
    if (!lundi) continue
    if (!groupes.has(lundi)) groupes.set(lundi, [])
    groupes.get(lundi).push(jour)
  }
  const datesChargees = new Set(dates)
  return [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([lundi, lignes]) => {
    const fin = dimancheDeLaSemaine(lundi)
    const fournis = [...datesChargees].filter((d) => d >= lundi && d <= fin).length
    return {
      debut: lundi, fin, lundi,
      cumulSemaine: lignes.reduce((s, j) => s + (Number(j.totalSecondes) || 0), 0),
      partiel: fournis < 7, joursFournis: fournis,
      jours: [...lignes].sort((a, b) => a.dateStr.localeCompare(b.dateStr)),
    }
  })
}

export function overtimeChart(rows, dates, mode) {
  if (mode === 'daily')
    return overtimeEmployees(rows)
      .filter((r) => r.overtime > 0)
      .slice(0, 8)
      .map((r) => ({
        label: `${r.employee.first_name || ''} ${r.employee.last_name || ''}`,
        seconds: r.overtime,
      }))
  const groups =
    mode === 'monthly'
      ? Array.from({ length: Math.ceil(dates.length / 7) }, (_, i) => ({
          label: `${i * 7 + 1}–${Math.min(dates.length, (i + 1) * 7)}`,
          seconds: 0,
        }))
      : dates.map((date) => ({
          label: date.slice(8) + '/' + date.slice(5, 7),
          seconds: 0,
        }))
  for (const row of rows) {
    const index = dates.indexOf(row.dateStr)
    if (index >= 0)
      groups[mode === 'monthly' ? Math.floor(index / 7) : index].seconds +=
        row.overtime.totalOvertimeSeconds || 0
  }
  return groups
}

export function csvCell(value) {
  const text = String(value ?? '')
  return (
    '"' +
    (/^[=+\-\t\r]/.test(text) ? "'" : '') +
    text.replaceAll('"', '""') +
    '"'
  )
}

// Supabase caps responses: a monthly view must not silently omit later rows.
export async function loadOvertimeRows(query) {
  const rows = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) return rows
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 🌙 LA SORTIE APRÈS MINUIT — elle appartient à la journée qui l'a vue ENTRER
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT, CONSTATÉ SUR LES DONNÉES RÉELLES (10/12/2026, En-Nous).
//
//    Hippo BIYOKILA pointait son entrée le 10/12 à 07:51 (heure du Bénin) et
//    sa sortie le 11/12 à 00:44. Sa journée fait 16 h 53 de travail — et
//    l'écran des heures supplémentaires ne l'affichait PAS DU TOUT, alors
//    qu'Emma BAYLE (entrée 12:17, sortie le même soir) s'affichait.
//
//    Deux causes, empilées :
//
//    1. LA SORTIE ÉTAIT JETÉE. L'appariement exigeait que l'entrée ET la
//       sortie portent les deux la date examinée (`check_time.slice(0,10)`).
//       Une sortie à 00:44 porte la date du LENDEMAIN : elle ne pouvait
//       jamais refermer l'entrée de la veille. La journée disparaissait — pas
//       « 0 heure », pas d'avertissement : l'employé sortait de la liste.
//
//    2. LE PLAFOND DE 16 H. Un garde-fou refusait toute journée de plus de
//       16 h (« hours <= 16 »). Même en appariant correctement, ces 16 h 53
//       auraient encore été rejetées. Ce plafond n'est écrit nulle part
//       comme une règle : c'est une protection contre les pointages aberrants
//       (une entrée jamais refermée qui courrait sur trois jours). Le vrai
//       danger, c'est le pointage fantôme, pas la journée longue.
//
// ⚠️ CE QUI CHANGE, ET CE QUI NE CHANGE PAS.
//
//    La fenêtre d'appariement passe de « même jour » à 14 h après l'entrée.
//    C'est la borne qui est déjà utilisée par la paie (`APPARIEMENT_H` dans
//    `payrollService.calculateWorkedMinutesByDay`) : le constat et le payé
//    doivent lire la même journée, sinon l'écart qu'on affiche est un
//    artefact de l'écran. 14 h couvre une nuit normale (07:51 → 00:44 fait
//    16 h 53, donc dépasse… voir ci-dessous).
//
//    ⚠️ 14 h NE SUFFISENT PAS POUR CETTE JOURNÉE-LÀ, et c'est volontaire de
//       le dire ici plutôt que de relever la borne en silence : 07:51 → 00:44
//       font 16 h 53. La borne retenue est donc 18 h — assez pour une journée
//       de 17 h, trop courte pour qu'une entrée oubliée avale la suivante
//       (une entrée à 08:00 appariée à 02:00 le surlendemain ferait 42 h).
//
//    Une entrée jamais refermée ne produit toujours AUCUNE heure : on ne
//    fabrique pas de la durée à partir d'un pointage incomplet.
// ═══════════════════════════════════════════════════════════════════════════
const APPARIEMENT_MAX_H = 18

/** La date calendaire (UTC) d'un horodatage ISO, ou '' si illisible. */
const jourDe = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '')

// Assign an overnight shift to its entry day; do not count it again the next day.
export function overtimeWorkedSeconds(attendances, dateStr) {
  let currentIn = null
  let total = 0
  for (const attendance of attendances) {
    if (attendance.check_type === 'in') {
      //  ⚠️ Une entrée ne peut refermer qu'une entrée de SA date. Deux entrées
      //     de suite (badgeuse qui bégaie) ne s'additionnent pas : la seconde
      //     remplace la première, comme avant.
      currentIn = jourDe(attendance.check_time) === dateStr ? attendance : null
    } else if (attendance.check_type === 'out' && currentIn) {
      const heures =
        (new Date(attendance.check_time) - new Date(currentIn.check_time)) /
        3600000
      //  ⚠️ Bornes : une sortie AVANT l'entrée (horloge qui recule) et une
      //     sortie au-delà de 18 h (entrée oubliée, pas une journée de
      //     travail) ne comptent ni l'une ni l'autre.
      if (heures >= 0 && heures <= APPARIEMENT_MAX_H) {
        total += calculerDureeSecondes(
          currentIn.check_time,
          attendance.check_time,
        )
        currentIn = null
      } else if (heures > APPARIEMENT_MAX_H) {
        //  Une sortie trop lointaine ne referme rien : l'entrée reste ouverte.
        currentIn = null
      }
    }
  }
  return total
}

export { APPARIEMENT_MAX_H }
