// Wording is backed by unread bell entries, never inferred from the page alone.
export function messageMessager(notifications = [], domaine) {
  const nonLues = notifications.filter(n => !n.read)
  const type = valeur => nonLues.some(n => n.key?.startsWith('alertes_grp_') && Array.isArray(n.typesAlertes) && n.typesAlertes.includes(valeur))
  const chemin = valeur => nonLues.some(n => n.path?.split(/[?#]/)[0] === `/${valeur}`)
  const heures = type('heures_sup') || nonLues.some(n => n.category === 'heures_supplementaires' || n.path?.split(/[?#]/)[0] === '/heures-supplementaires')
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

// Select the same real unread entry that justifies the displayed sentence.
// Aggregated entries target a list, never an invented individual employee.
export function cibleMessager(notifications = [], domaine, entrepriseId) {
  const message = messageMessager(notifications, domaine)
  if (!message) return null
  const notification = notifications.find(n => !n.read && messageMessager([n], domaine) === message)
  if (!notification) return null
  const pages = { absences: '/absences', planning: '/planning', retards: '/retards', pointages: '/pointages', heures: '/heures-supplementaires' }
  const source = notification.path
  const path = typeof source === 'string' && /^\/(pointages|retards|absences|planning|heures-supplementaires)([?#]|$)/.test(source)
    ? source : pages[domaine]
  // Request tabs and typed server groups can have only a generic /pointages
  // route. Keep the relevant domain list instead of losing the message context.
  let destination = ['absences', 'planning', 'retards'].includes(domaine) ? pages[domaine] : path
  const parametres = new URLSearchParams(path.split('?')[1]?.split('#')[0] || '')
  const dateSource = parametres.get('date')
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateSource || '') ? dateSource
    : notification.key?.match(/^(?:retards|oublis)_(\d{4}-\d{2}-\d{2})$/)?.[1] || null
  if (destination.split(/[?#]/)[0] === '/pointages' && entrepriseId && entrepriseId !== 'all') {
    const url = new URL(destination, 'https://encheck.invalid')
    url.searchParams.set('entreprise', entrepriseId)
    destination = url.pathname + url.search + url.hash
  }
  return { path: destination, date, key: notification.key }
}

export function rejoindreListeMessager(selector) {
  requestAnimationFrame(() => {
    const region = document.querySelector(selector)
    if (!region) return
    // Focus the destination, not the now-dismissed note. No layout/style change.
    if (!region.hasAttribute('tabindex')) region.setAttribute('tabindex', '-1')
    region.focus({ preventScroll: true })
    region.scrollIntoView({ block: 'start', behavior: 'instant' })
  })
}
