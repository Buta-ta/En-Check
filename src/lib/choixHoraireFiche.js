// Préparation du formulaire : aucun choix ni aucune heure n'est prérempli.
// La validation serveur reste obligatoire ; en particulier, elle utilise la
// date et le fuseau de l'entreprise pour refuser une écriture rétroactive.
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
export function nouveauChoixHoraire() {
  return { mode: '', portee: '', date: '', modeleId: '', debut: '', fin: '', jours: [],
    pause: null, pauseDebut: '', pauseFin: '', bascule: '', tolerance: '' }
}
function dateValide(texte) {
  if (!DATE.test(texte || '')) return false
  const ms = Date.parse(`${texte}T00:00:00Z`)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === texte
}
function minutes(heure) { return Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5)) }
function pauseDansService(debut, fin, pauseDebut, pauseFin) {
  const service = (minutes(fin) - minutes(debut) + 1440) % 1440
  const offset = (minutes(pauseDebut) - minutes(debut) + 1440) % 1440
  const pause = (minutes(pauseFin) - minutes(pauseDebut) + 1440) % 1440
  return pause > 0 && offset + pause <= service
}
export function preparerChoixHoraire(choix, { enterpriseId, employeeId, modeles = [], versionAttendue = null } = {}) {
  const erreurs = []
  if (!enterpriseId || !employeeId) erreurs.push('Enregistrez d’abord la personne dans son entreprise.')
  if (!['general', 'modele', 'personnel'].includes(choix?.mode)) erreurs.push('Choisissez comment définir les horaires.')
  if (!['habituel', 'jour'].includes(choix?.portee)) erreurs.push('Choisissez si ces horaires sont habituels ou pour une date seulement.')
  if (!dateValide(choix?.date)) erreurs.push('Choisissez une date valide.')
  if (choix?.mode === 'modele' && !modeles.some(m => m.id === choix.modeleId && m.enterprise_id === enterpriseId && m.is_active === true)) {
    erreurs.push('Choisissez un modèle actif de cette entreprise.')
  }
  let details = null
  if (choix?.mode === 'personnel') {
    if (!HEURE.test(choix.debut || '') || !HEURE.test(choix.fin || '') || choix.debut === choix.fin) erreurs.push('Indiquez des heures de début et de fin différentes.')
    if (!Array.isArray(choix.jours) || choix.jours.length === 0 || choix.jours.some(j => !Number.isInteger(j) || j < 1 || j > 7) || new Set(choix.jours).size !== choix.jours.length) erreurs.push('Choisissez au moins un jour de travail.')
    if (choix.portee === 'jour' && dateValide(choix.date) && Array.isArray(choix.jours) &&
        !choix.jours.includes(new Date(`${choix.date}T00:00:00Z`).getUTCDay() || 7)) erreurs.push('Incluez le jour correspondant à la date choisie.')
    if (typeof choix.pause !== 'boolean') erreurs.push('Précisez si une pause est prévue.')
    if (choix.pause === true && (!HEURE.test(choix.pauseDebut || '') || !HEURE.test(choix.pauseFin || '') ||
      (HEURE.test(choix.debut || '') && HEURE.test(choix.fin || '') && !pauseDansService(choix.debut, choix.fin, choix.pauseDebut, choix.pauseFin)))) erreurs.push('Indiquez une pause comprise dans les horaires de travail.')
    if (choix.bascule && !HEURE.test(choix.bascule)) erreurs.push('Vérifiez l’heure de changement de journée.')
    if (choix.tolerance !== '' && (!/^\d{1,4}$/.test(String(choix.tolerance)) || Number(choix.tolerance) > 1439)) erreurs.push('Vérifiez la tolérance en minutes.')
    if (!erreurs.length) details = {
      debut: choix.debut, fin: choix.fin, jours: [...choix.jours].sort((a, b) => a - b), pause: choix.pause,
      pause_debut: choix.pause ? choix.pauseDebut : null, pause_fin: choix.pause ? choix.pauseFin : null,
      bascule: choix.bascule || null, tolerance_minutes: choix.tolerance === '' ? null : Number(choix.tolerance),
    }
  }
  if (erreurs.length) return { valide: false, erreurs }
  return { valide: true, erreurs: [], parametres: {
    p_enterprise: enterpriseId, p_employee: employeeId, p_effet: choix.date, p_portee: choix.portee,
    p_mode: choix.mode, p_modele: choix.mode === 'modele' ? choix.modeleId : null,
    p_details: details, p_version_attendue: versionAttendue,
  } }
}
