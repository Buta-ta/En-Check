// Adaptateur de paie en recette : même stockage et même priorité que Planning.
// Aucun écrivain, aucun accès implicite ni activation de production.
import { lireCasesPlanning, preparerCasePlanning } from './planningCases'
import { choisirCasePartagee } from '../lib/casePartageePlanning'
import { isValidTimezone } from '../utils/timezoneUtils'

const JOUR_MS = 86400000
export function datePaieMs(jour) {
  const ms = typeof jour === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(jour) ? Date.parse(`${jour}T00:00:00Z`) : NaN
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== jour) throw new Error('Planning de paie indisponible')
  return ms
}
export const decalerJourPaie = (jour, delta) => new Date(datePaieMs(jour) + delta * JOUR_MS).toISOString().slice(0, 10)
export function joursPaie(debut, fin) {
  const a = datePaieMs(debut), b = datePaieMs(fin)
  if (b < a || b - a > 400 * JOUR_MS) throw new Error('Période de paie invalide')
  return Array.from({ length: (b - a) / JOUR_MS + 1 }, (_, i) => new Date(a + i * JOUR_MS).toISOString().slice(0, 10))
}

export async function chargerCasesPaie(client, { enterpriseId, employeeIds, debut, fin, fuseau }) {
  joursPaie(debut, fin)
  if (!enterpriseId || !Array.isArray(employeeIds) || employeeIds.some(id => typeof id !== 'string' || !id.trim()) ||
      new Set(employeeIds).size !== employeeIds.length || !isValidTimezone(fuseau)) throw new Error('Planning de paie indisponible')
  const lecture = { enterpriseId, employeeIds: [...employeeIds].sort(), debut: decalerJourPaie(debut, -2), fin: decalerJourPaie(fin, 1),
    fuseau, generales: Object.create(null), personnelles: Object.fromEntries([...employeeIds].sort().map(id => [id, Object.create(null)])) }
  // La RPC accepte 500 salariés et 63 dates au maximum. Ne pas tronquer une
  // longue période ; comparer le général entre lots de salariés.
  const dates = joursPaie(lecture.debut, lecture.fin)
  for (let d = 0; d < dates.length; d += 63) {
    let generalTemoin = null
    for (let i = 0; i < employeeIds.length; i += 500) {
      const lignes = await lireCasesPlanning(client, { enterpriseId, employeeIds: lecture.employeeIds.slice(i, i + 500), debut: dates[d], fin: dates[Math.min(d + 62, dates.length - 1)] })
      const generales = lignes.filter(l => l.employee_id === null).sort((a, b) => a.jour.localeCompare(b.jour))
      const signature = JSON.stringify(generales)
      if (generalTemoin !== null && signature !== generalTemoin) throw new Error('Le planning général a changé pendant la lecture')
      generalTemoin = signature
      for (const ligne of lignes) {
        const cible = ligne.employee_id === null ? lecture.generales : lecture.personnelles[ligne.employee_id]
        cible[ligne.jour] = ligne
      }
    }
  }
  return lecture
}

export function casesSalariePaie(lecture, employeeId, enterpriseId, debut, fin) {
  datePaieMs(debut); datePaieMs(fin)
  if (!lecture || typeof lecture.debut !== 'string' || typeof lecture.fin !== 'string' || lecture.enterpriseId !== enterpriseId || !lecture.employeeIds?.includes(employeeId) ||
      !Object.hasOwn(lecture.personnelles || {}, employeeId) || !lecture.generales || !isValidTimezone(lecture.fuseau) ||
      lecture.debut > debut || lecture.fin < fin) throw new Error('Planning de paie incomplet ou hors périmètre')
  return { ...lecture, employeeId, personnelles: lecture.personnelles[employeeId] }
}

// Plans historiques fournis par construirePlanningsParJour ; la priorité
// n'est pas recopiée ici : choisirCasePartagee est aussi utilisé par Planning.
export function resoudrePlanCasePaie({ lecture, jour, affectation, planAncien, planGeneral, basePersonnelleValide = true, baseGeneraleValide = true }) {
  if (!lecture?.employeeId || !lecture.employeeIds?.includes(lecture.employeeId) || !lecture.personnelles || !lecture.generales ||
      jour < lecture.debut || jour > lecture.fin) throw new Error('Planning de paie incomplet')
  const personnelle = lecture.personnelles[jour] ?? null, generale = lecture.generales[jour] ?? null
  const choix = choisirCasePartagee({ personnelle, generale, affectation, override: null })
  if (choix.type === 'indisponible') throw new Error('Planning de paie invalide')
  const numero = new Date(datePaieMs(jour)).getUTCDay() || 7
  const repos = source => ({ start_time: null, end_time: null, has_break: false, break_start: null, break_end: null,
    work_days: [], repos: true, sourcePlanning: source, late_tolerance_minutes: 0 })
  if (['personnelle', 'generale'].includes(choix.type)) {
    const c = preparerCasePlanning(choix.case)
    if (c.jour !== jour) throw new Error('Planning de paie hors date')
    const provenance = { source: choix.type, revision: c.revision, reprise: choix.reprise === true }
    if (!c.actif) return { ...repos(choix.type), provenanceCase: provenance }
    return { start_time: c.debut, end_time: c.fin, has_break: c.pause, break_start: c.pauseDebut, break_end: c.pauseFin,
      work_days: [numero], sourcePlanning: choix.type, late_tolerance_minutes: choix.type === 'generale' ? (planGeneral?.late_tolerance_minutes ?? 0) : 0,
      provenanceCase: provenance }
  }
  const utilisePersonnel = choix.type !== 'ancien_general' && affectation && affectation.is_active !== false && (affectation.use_custom_hours || affectation.schedule_id)
  if (utilisePersonnel ? !basePersonnelleValide : !baseGeneraleValide) throw new Error('Grille de paie illisible')
  const plan = choix.type === 'ancien_general' ? planGeneral : planAncien
  // Une affectation présente mais illisible ne devient pas le général.
  if (!plan) {
    if (choix.type === 'ancien' && affectation && affectation.is_active !== false && (affectation.use_custom_hours || affectation.schedule_id)) throw new Error('Affectation de paie illisible')
    return null // absence vérifiée de créneau ; jamais un seuil inventé
  }
  if (!Array.isArray(plan.work_days)) throw new Error('Jours de travail indisponibles')
  if (!plan.work_days.includes(numero)) return repos(plan.sourcePlanning || 'historique')
  preparerCasePlanning({ jour, actif: true, repriseGeneral: false, revision: null, debut: plan.start_time?.slice(0, 5), fin: plan.end_time?.slice(0, 5),
    pause: plan.has_break, pauseDebut: plan.has_break ? plan.break_start?.slice(0, 5) : null, pauseFin: plan.has_break ? plan.break_end?.slice(0, 5) : null })
  return plan
}
