import { preparerCasePlanning } from '../services/planningCases'

// Ordre des cases existantes : décision personnelle datée, ancienne
// affectation individuelle, décision générale datée, ancienne grille générale.
// Une reprise explicite court-circuite l'ancienne affectation personnelle.
export function choisirCasePartagee({ personnelle, generale, affectation, override }) {
  try {
    const personnel = personnelle ? preparerCasePlanning(personnelle) : null
    const general = generale ? preparerCasePlanning(generale) : null
    if (general?.repriseGeneral) throw new Error('Case générale invalide')
    if (personnel && !personnel.repriseGeneral) return { type: 'personnelle', case: personnel }
    if (personnel?.repriseGeneral) return general ? { type: 'generale', case: general, reprise: true } : { type: 'ancien_general' }
    if (override || (affectation && affectation.is_active !== false && (affectation.use_custom_hours || affectation.schedule_id))) return { type: 'ancien' }
    if (general) return { type: 'generale', case: general, reprise: false }
    return { type: 'ancien' }
  } catch { return { type: 'indisponible' } }
}

export function shiftDepuisCasePartagee(caseJour, source, teinte) {
  teinte = caseJour.couleur || teinte
  if (!caseJour.actif) return { isRest: true, name: 'Repos', label: 'Repos', subtitle: 'Jour de repos', start_time: 'Repos', end_time: 'Repos', has_break: false, variant: 'conge', color: teinte, partage: true }
  const nuit = caseJour.debut >= '19:00' || caseJour.fin <= '07:00'
  return {
    name: source === 'generale' ? 'Planning général' : 'Horaire personnalisé',
    start_time: caseJour.debut, end_time: caseJour.fin, has_break: caseJour.pause,
    break_start: caseJour.pauseDebut, break_end: caseJour.pauseFin,
    variant: source === 'generale' ? 'standard' : nuit ? 'nuit' : caseJour.debut >= '13:00' ? 'garde' : 'standard',
    source: source === 'generale' ? 'default' : 'custom', color: teinte, partage: true,
  }
}
