// Une absence peut correspondre à plusieurs pointages conflictuels. Quand
// plusieurs lignes existent, exposer d'abord un conflit encore à arbitrer ;
// sinon conserver le conflit le plus récent déjà chargé (la requête est triée).
export function findConflictForAbsence(conflicts = [], absenceId) {
  return conflicts.find((conflict) =>
    conflict.absence_id === absenceId && conflict.status === 'pending'
  ) || conflicts.find((conflict) => conflict.absence_id === absenceId) || null
}
