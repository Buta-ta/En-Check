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
  if (jours.some((shift) => shift?.isScheduleUnavailable || shift?.isTransitionIndisponible || shift?.isScheduleUndefined)) {
    return { etat: 'controle_incomplet' }
  }
  const intervalles = []
  for (const [index, shift] of jours.entries()) {
    if (!shift || shift.isRest || shift.isAbsence) continue
    const a = shift.start_time
    const b = shift.end_time
    if (!a && !b) continue
    const start = lireMinute(a)
    const end = lireMinute(b)
    if (start === null || end === null) return { etat: 'controle_incomplet' }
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
  return reposMaxMinutes >= Number(reposMinimumHeures) * 60
    ? { etat: 'repos_identifie', reposMaxMinutes }
    : { etat: 'repos_a_prevoir', reposMaxMinutes }
}
