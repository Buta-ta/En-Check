const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/

function sansHoraire(label) {
  return {
    mode: 'none',
    label,
    startTime: null,
    endTime: null,
    hasBreak: false,
    breakStart: null,
    breakEnd: null,
    toleranceMinutes: 0,
  }
}

/**
 * Présente une exception datée dans Pointages sans interpréter la sentinelle
 * technique 00:00–00:01 comme un vrai horaire. Une absence de ligne conserve
 * le calcul récurrent; une exception présente est toujours prioritaire.
 */
export function horairePointagesExceptionDatee(exception, {
  date = null,
  employeeSchedule = null,
  defaultSchedule = null,
} = {}) {
  if (!exception || exception.statut === 'absent') return null
  if (exception.statut !== 'present') throw new Error('Exception horaire indisponible')

  if (exception.etat === 'retire') return sansHoraire('Créneau retiré pour cette date')
  if (exception.etat === 'repos') return sansHoraire('Repos prévu')
  if (exception.etat === 'indefini') return sansHoraire('Horaire entreprise non défini pour cette date')
  if (exception.etat !== 'travail' || !['exception', 'entreprise'].includes(exception.source) ||
      !HEURE.test(exception.debut || '') || !HEURE.test(exception.fin || '') ||
      typeof exception.pause !== 'boolean' || (exception.pause &&
        (!HEURE.test(exception.pause_debut || '') || !HEURE.test(exception.pause_fin || '')))) {
    throw new Error('Exception horaire indisponible')
  }

  const suitEntreprise = exception.source === 'entreprise'
  if (suitEntreprise && date && defaultSchedule) {
    const d = new Date(`${date}T12:00:00Z`)
    const jour = Number.isFinite(d.getTime()) ? (d.getUTCDay() || 7) : null
    if (!jour || !Array.isArray(defaultSchedule.work_days) || !defaultSchedule.work_days.includes(jour)) {
      return sansHoraire('Aucun horaire prévu ce jour-là')
    }
  }
  const toleranceSource = suitEntreprise
    ? defaultSchedule
    : employeeSchedule?.work_schedules

  return {
    mode: suitEntreprise ? 'enterprise' : 'personal',
    label: suitEntreprise
      ? defaultSchedule?.name
        ? `Planning général · ${defaultSchedule.name}`
        : 'Planning général entreprise'
      : 'Exception datée',
    startTime: exception.debut,
    endTime: exception.fin,
    hasBreak: exception.pause,
    breakStart: exception.pause ? exception.pause_debut : null,
    breakEnd: exception.pause ? exception.pause_fin : null,
    toleranceMinutes: Number(toleranceSource?.late_tolerance_minutes || 0),
  }
}
