// Une absence peut correspondre à plusieurs pointages conflictuels. Quand
// plusieurs lignes existent, exposer d'abord un conflit encore à arbitrer ;
// sinon conserver le conflit le plus récent déjà chargé (la requête est triée).
export function findConflictForAbsence(conflicts = [], absenceId) {
  return conflicts.find((conflict) =>
    conflict.absence_id === absenceId && conflict.status === 'pending'
  ) || conflicts.find((conflict) => conflict.absence_id === absenceId) || null
}

/** Associe les conflits en attente aux absences réellement chargées, sans fabriquer de contexte. */
export function getPendingConflictsWithAbsences(conflicts = [], absences = []) {
  const absencesById = new Map(absences.map((absence) => [absence.id, absence]))
  return conflicts.flatMap((conflict) => {
    const absence = absencesById.get(conflict.absence_id)
    return conflict.status === 'pending' && absence ? [{ absence, conflict }] : []
  })
}

/** Retourne le premier conflit pending dont l'absence est encore chargée. */
export function findNextPendingConflict(conflicts = [], absences = []) {
  return getPendingConflictsWithAbsences(conflicts, absences)[0] || null
}
