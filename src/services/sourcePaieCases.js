import { decalerJourPaie, joursPaie } from './casesPaie'
import { chargerGestesPaie } from './lectureGestesPaie'
import { lireSourcePaie } from './lectureSourcePaie'
import { construirePauses } from './pausesService'
import { heureLocaleVersUTC, isValidTimezone } from '../utils/timezoneUtils'

export function fenetreSourcePaieCases(debut, fin, fuseau) {
  joursPaie(debut, fin)
  if (!isValidTimezone(fuseau)) throw new Error('Fuseau de paie indisponible')
  return { debut: heureLocaleVersUTC(decalerJourPaie(debut, -1), 0, 0, 0, fuseau),
    finExclusive: heureLocaleVersUTC(decalerJourPaie(fin, 2), 0, 0, 0, fuseau) }
}

export async function chargerSourcesPlanningPaie(client, { enterpriseId, employees, debut, fin, fuseau }) {
  const ids = employees.map(e => e.id)
  if (employees.some(e => e.enterprise_id !== enterpriseId)) throw new Error('Salarié de paie hors périmètre')
  const [lecture, pausesBrutes] = await Promise.all([
    chargerGestesPaie(client, { enterpriseId, employeeIds: ids, debut, fin, fuseau }),
    lireSourcePaie({ enterpriseId, construireRequete: () => client.rpc('encheck_pauses_lire', {
      p_enterprise: enterpriseId, p_du: decalerJourPaie(debut, -1), p_au: decalerJourPaie(fin, 1),
    }, { count: 'exact' }).order('jour', { ascending: true }).order('id') }),
  ])
  const pauses = Object.fromEntries(ids.map(id => [id, []]))
  for (const p of pausesBrutes) {
    const id = p.employe_id || p.employee_id
    if (!id || !Number.isFinite(Date.parse(p.debut)) || (p.fin != null && (!Number.isFinite(Date.parse(p.fin)) || Date.parse(p.fin) <= Date.parse(p.debut))) ||
        !['reelle', 'presumee', 'validee', 'ecartee'].includes(p.statut) || !['pointee', 'presumee', 'admin'].includes(p.source)) throw new Error('Pauses de paie indisponibles')
    if (Object.hasOwn(pauses, id)) pauses[id].push(p)
  }
  for (const id of ids) pauses[id] = construirePauses(pauses[id]).paies
  return { lecture, affectations: [], pauses }
}
