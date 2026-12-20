/** Indexe les fériés applicables tels quels : « travaillé » ne désactive pas le jour. */
export function indexerFeriesPlanning(feries = []) {
  const parDate = new Map()
  for (const ferie of Array.isArray(feries) ? feries : []) {
    if (ferie?.date) parDate.set(ferie.date, ferie)
  }
  return { dates: new Set(parDate.keys()), parDate }
}

/**
 * Garde séparés l’horaire et l’information férié. Une date sans horaire porte
 * une carte fériée ; une date avec un horaire conserve ses heures et reçoit le
 * férié comme métadonnée, sans devenir une case protégée par son seul statut.
 */
export function retirerMarqueurFeriePlanning(horaire) {
  if (!horaire || typeof horaire !== 'object') return horaire
  const resultat = { ...horaire }
  delete resultat.holiday
  delete resultat.isHoliday
  delete resultat.isHolidayOnly
  return resultat
}

export function associerFerieAuPlanning(horaire, ferie) {
  if (horaire) {
    const resultat = retirerMarqueurFeriePlanning(horaire)
    return ferie ? { ...resultat, holiday: ferie } : resultat
  }
  if (!ferie) return null

  return {
    start_time: 'Férié',
    end_time: ferie.name || 'Jour férié',
    has_break: false,
    variant: 'ferie',
    isHoliday: true,
    isHolidayOnly: true,
    label: ferie.name || 'Jour férié',
    holiday: ferie,
  }
}
