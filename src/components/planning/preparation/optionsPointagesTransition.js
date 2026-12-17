// Garde de la prévisualisation interne de Planning uniquement. Ne jamais
// fabriquer une sortie à partir de l'ancien planning pour une journée nouvelle
// ou inconnue. Le raccordement versionné nécessite une période explicitement
// fournie couvrant tous les badges, et le fuseau autorisé de l'entreprise.
import { jourEntreeTransition } from '../../../../supabase/preparations/horaires/jourTravailTransition'

export function optionsPointagesTransition({ actif, lecture, options, periode, fuseau }) {
  if (!actif || lecture?.systeme === 'ancien') return options
  const protegees = {
    ...options,
    enableAutoClose: false,
    employeeSchedule: null,
    defaultSchedule: null,
    plan: null,
  }
  if (periode !== undefined) {
    if (lecture?.systeme !== 'versionne') throw new Error('Journée versionnée indisponible')
    protegees.jourTravailVersionne = {
      fuseau,
      resoudreEntree: instant => jourEntreeTransition({ instant, fuseau, lecture: periode }),
    }
  }
  return protegees
}
