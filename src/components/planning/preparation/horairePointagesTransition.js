import { horaireCelluleTransition } from '../../../lib/horaireCellulePlanning'
import { revisionValide } from '../../../../supabase/preparations/horaires/revisionUtils'

// L'affichage de Pointages doit utiliser la même ligne que Planning ; pas de
// lecture de l'affectation actuelle pour compléter une version inconnue.
export function horairePointagesTransition({ employee, date, lecture }) {
  const h = lecture?.horaire, p = lecture?.parametres
  if (lecture?.systeme !== 'versionne' || p?.etat !== 'connu' ||
      !revisionValide(h?.revision, h?.source) || !revisionValide(p.revision, p.source) ||
      !(p.tolerance_minutes === null || (Number.isSafeInteger(p.tolerance_minutes) && p.tolerance_minutes >= 0))) {
    throw new Error('Horaire versionné indisponible')
  }
  const cellule = horaireCelluleTransition({ employee, date }, lecture)
  if (cellule.etat === 'repos') return { mode: 'none', label: 'Repos prévu', startTime: null, endTime: null, hasBreak: false, breakStart: null, breakEnd: null, toleranceMinutes: p.tolerance_minutes ?? 15 }
  if (cellule.etat !== 'horaire') throw new Error('Horaire versionné indisponible')
  const shift = cellule.shift
  return {
    mode: h.source === 'general' ? 'enterprise' : 'personal', label: shift.name,
    startTime: shift.start_time, endTime: shift.end_time,
    hasBreak: shift.has_break, breakStart: shift.break_start, breakEnd: shift.break_end,
    toleranceMinutes: p.tolerance_minutes ?? 15,
  }
}
