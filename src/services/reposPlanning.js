const lireMinute = (valeur) => {
  if (typeof valeur !== 'string' || !/^[0-9]{2}:[0-9]{2}/.test(valeur)) return null
  const [heure, minute] = valeur.slice(0, 5).split(':').map(Number)
  if (heure > 23 || minute > 59) return null
  return heure * 60 + minute
}

/** Analyse uniquement les heures prévues (pas les présences). */
export function evaluerReposPlanning(jours = [], reposMinimumHeures = 24) {
  if (!Array.isArray(jours) || jours.length !== 7 || !Number.isFinite(Number(reposMinimumHeures)) || Number(reposMinimumHeures) <= 0) {
    return { etat: 'controle_incomplet' }
  }
  const joursInconnus = []
  const intervalles = []
  for (const [index, shift] of jours.entries()) {
    if (shift?.isScheduleUnavailable || shift?.isTransitionIndisponible || shift?.isScheduleUndefined) {
      joursInconnus.push(index)
      continue
    }
    // Une case vide n'est pas une preuve de repos : seul un repos, une absence
    // ou un jour férié explicitement identifié documente l'absence de service.
    if (!shift) {
      joursInconnus.push(index)
      continue
    }
    if (shift.isRest || shift.isAbsence) continue
    const a = shift.start_time
    const b = shift.end_time
    if (shift.isHoliday && !a && !b) continue
    if (!a && !b) {
      joursInconnus.push(index)
      continue
    }
    const start = lireMinute(a)
    const end = lireMinute(b)
    if (start === null || end === null) {
      joursInconnus.push(index)
      continue
    }
    const debut = index * 1440 + start
    let fin = index * 1440 + end
    if (fin <= debut) fin += 1440
    intervalles.push({ debut, fin })
  }
  intervalles.sort((a, b) => a.debut - b.debut)
  let curseur = 0
  let reposMaxMinutes = 0
  for (const intervalle of intervalles) {
    reposMaxMinutes = Math.max(reposMaxMinutes, intervalle.debut - curseur)
    curseur = Math.max(curseur, intervalle.fin)
  }
  reposMaxMinutes = Math.max(reposMaxMinutes, 7 * 1440 - curseur)
  if (joursInconnus.length) {
    return { etat: 'controle_incomplet', reposMaxMinutes, joursInconnus }
  }
  return reposMaxMinutes >= Number(reposMinimumHeures) * 60
    ? { etat: 'repos_identifie', reposMaxMinutes, joursInconnus: [] }
    : { etat: 'repos_a_prevoir', reposMaxMinutes, joursInconnus: [] }
}
