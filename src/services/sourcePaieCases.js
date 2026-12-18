import { chargerCasesPaie, decalerJourPaie, joursPaie } from './casesPaie'
import { chargerGestesPaie, CONTRAT_GESTES_PAIE } from './lectureGestesPaie'
import { lireSourcePaie } from './lectureSourcePaie'
import { construirePauses } from './pausesService'
import { heureLocaleVersUTC, isValidTimezone } from '../utils/timezoneUtils'

// Même porte privée que Planning ; un build de production retourne false.
export function recetteCasesPaieActive(recherche = '') {
  return import.meta.env.DEV && import.meta.env.VITE_RECETTE_CASES_PLANNING === 'true' && new URLSearchParams(recherche).get('recetteCases') === '1'
}

export function fenetreSourcePaieCases(debut, fin, fuseau) {
  joursPaie(debut, fin)
  if (!isValidTimezone(fuseau)) throw new Error('Fuseau de paie indisponible')
  return { debut: heureLocaleVersUTC(decalerJourPaie(debut, -1), 0, 0, 0, fuseau),
    finExclusive: heureLocaleVersUTC(decalerJourPaie(fin, 2), 0, 0, 0, fuseau) }
}

export async function chargerSourcesPlanningPaie(client, { enterpriseId, employees, debut, fin, fuseau, contratLecturePaie = null }) {
  if (contratLecturePaie !== null && contratLecturePaie !== CONTRAT_GESTES_PAIE) throw new Error('Contrat de paie inconnu')
  const gestes = contratLecturePaie === CONTRAT_GESTES_PAIE
  const ids = employees.map(e => e.id)
  if (employees.some(e => e.enterprise_id !== enterpriseId)) throw new Error('Salarié de paie hors périmètre')
  const [lecture, affectations, pausesBrutes] = await Promise.all([
    (gestes ? chargerGestesPaie : chargerCasesPaie)(client, { enterpriseId, employeeIds: ids, debut, fin, fuseau }),
    gestes ? Promise.resolve([]) : lireSourcePaie({ enterpriseId, construireRequete: () => client.from('employee_schedules').select('*, work_schedules(*)', { count: 'exact' })
      .eq('enterprise_id', enterpriseId).eq('is_active', true).order('id') }),
    lireSourcePaie({ enterpriseId, construireRequete: () => client.rpc('encheck_pauses_lire', {
      p_enterprise: enterpriseId, p_du: decalerJourPaie(debut, -1), p_au: decalerJourPaie(fin, 1),
    }, { count: 'exact' }).order('jour', { ascending: true }).order('id') }),
  ])
  const affectationsUtiles = affectations.filter(a => ids.includes(a.employee_id))
  if (new Set(affectationsUtiles.map(a => a.employee_id)).size !== affectationsUtiles.length || affectationsUtiles.some(a =>
    a.work_schedules && a.work_schedules.enterprise_id !== enterpriseId)) throw new Error('Affectations de paie ambiguës ou hors périmètre')
  const pauses = Object.fromEntries(ids.map(id => [id, []]))
  for (const p of pausesBrutes) {
    const id = p.employe_id || p.employee_id
    if (!id || !Number.isFinite(Date.parse(p.debut)) || (p.fin != null && (!Number.isFinite(Date.parse(p.fin)) || Date.parse(p.fin) <= Date.parse(p.debut))) ||
        !['reelle', 'presumee', 'validee', 'ecartee'].includes(p.statut) || !['pointee', 'presumee', 'admin'].includes(p.source)) throw new Error('Pauses de paie indisponibles')
    if (Object.hasOwn(pauses, id)) pauses[id].push(p)
  }
  for (const id of ids) pauses[id] = construirePauses(pauses[id]).paies
  return { lecture, affectations: affectationsUtiles, pauses }
}
