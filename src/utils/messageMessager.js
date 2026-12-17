// Wording is backed by unread bell entries, never inferred from the page alone.
export function messageMessager(notifications = [], domaine) {
  const nonLues = notifications.filter(n => !n.read)
  const type = valeur => nonLues.some(n => n.key?.startsWith('alertes_grp_') && Array.isArray(n.typesAlertes) && n.typesAlertes.includes(valeur))
  const chemin = valeur => nonLues.some(n => n.path?.split('#')[0] === `/${valeur}`)
  const heures = type('heures_sup') || nonLues.some(n => n.category === 'heures_supplementaires' || n.path?.split('#')[0] === '/heures-supplementaires')
  if (domaine === 'absences' && (chemin('absences') || type('demande_conges'))) return 'Une demande d’absence attend votre réponse.'
  if (domaine === 'planning' && chemin('planning')) return 'Une demande de modification est à consulter.'
  if (domaine === 'retards' && (chemin('retards') || type('retard'))) return 'Un nouveau retard a été signalé.'
  if (domaine === 'heures') return heures ? 'Des heures supplémentaires sont à vérifier.' : null
  if (domaine === 'pointages') {
    // The Pointages bell also includes overtime. Do not call it an anomaly.
    const anomalie = nonLues.some(n => n.key?.startsWith('alertes_grp_')
      ? Array.isArray(n.typesAlertes) && n.typesAlertes.some(t => ['anomalie', 'absent', 'assiduite_signal', 'horloge', 'hors_planning', 'hors_zone', 'journee_courte', 'pause_anomalie', 'pointage_anomalie', 'pointage_modifie', 'pointage_supprime', 'retard', 'sans_sortie', 'sortie_anticipee', 'suspect'].includes(t))
      : ['pointages', 'assiduite'].includes(n.category))
    if (anomalie) return 'Une anomalie de pointage est à consulter.'
    if (heures) return 'Des heures supplémentaires sont à vérifier.'
  }
  return null
}
