const sansHoraire = (label) => ({
  mode: 'none', label, startTime: null, endTime: null,
  hasBreak: false, breakStart: null, breakEnd: null, toleranceMinutes: 0,
})

const jourISO = (date) => {
  const d = new Date(`${date}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return d.getUTCDay() || 7
}
const heuresValides = (debut, fin) => Boolean(debut && fin)
const h = (value) => String(value).slice(0, 5)

/** Retourne uniquement l'horaire qui s'applique à cette date précise. */
export function horairePointagesRecurrent({ date, planningActive, employeeSchedule = null, defaultSchedule = null }) {
  if (!planningActive) return sansHoraire('Planning non disponible dans En-Check (option non activée)')
  const jour = jourISO(date)
  if (!jour) return sansHoraire('Date du planning indisponible')

  // Une affectation personnelle est prioritaire : son jour de repos ne doit
  // pas être remplacé par le planning général de l'entreprise.
  if (employeeSchedule) {
    const custom = employeeSchedule.use_custom_hours === true
    const jours = custom ? employeeSchedule.custom_work_days : employeeSchedule.work_schedules?.work_days
    if (!Array.isArray(jours) || !jours.includes(jour)) return sansHoraire('Aucun horaire prévu ce jour-là')
    const debut = custom ? employeeSchedule.custom_start_time : employeeSchedule.work_schedules?.start_time
    const fin = custom ? employeeSchedule.custom_end_time : employeeSchedule.work_schedules?.end_time
    if (!heuresValides(debut, fin)) return sansHoraire('Horaire non renseigné pour aujourd’hui')
    const pause = custom ? employeeSchedule.custom_has_break : employeeSchedule.work_schedules?.has_break
    const pauseDebut = custom ? employeeSchedule.custom_break_start : employeeSchedule.work_schedules?.break_start
    const pauseFin = custom ? employeeSchedule.custom_break_end : employeeSchedule.work_schedules?.break_end
    return {
      mode: 'personal',
      label: !custom && employeeSchedule.work_schedules?.name
        ? `Planning perso · ${employeeSchedule.work_schedules.name}` : 'Planning personnalisé',
      startTime: h(debut), endTime: h(fin), hasBreak: Boolean(pause),
      breakStart: pauseDebut ? h(pauseDebut) : null,
      breakEnd: pauseFin ? h(pauseFin) : null,
      toleranceMinutes: Number(employeeSchedule.work_schedules?.late_tolerance_minutes || 0),
    }
  }

  if (defaultSchedule) {
    if (!Array.isArray(defaultSchedule.work_days) || !defaultSchedule.work_days.includes(jour)) {
      return sansHoraire('Aucun horaire prévu ce jour-là')
    }
    if (!heuresValides(defaultSchedule.start_time, defaultSchedule.end_time)) {
      return sansHoraire('Horaire non renseigné pour aujourd’hui')
    }
    return {
      mode: 'enterprise',
      label: defaultSchedule.name ? `Planning général · ${defaultSchedule.name}` : 'Planning général entreprise',
      startTime: h(defaultSchedule.start_time), endTime: h(defaultSchedule.end_time),
      hasBreak: Boolean(defaultSchedule.has_break),
      breakStart: defaultSchedule.break_start ? h(defaultSchedule.break_start) : null,
      breakEnd: defaultSchedule.break_end ? h(defaultSchedule.break_end) : null,
      toleranceMinutes: Number(defaultSchedule.late_tolerance_minutes || 0),
    }
  }
  return sansHoraire('Aucun créneau En-Check assigné')
}
