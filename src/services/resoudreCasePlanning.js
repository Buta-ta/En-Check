// Résolution préparatoire, sans accès réseau ni activation. L'appelant doit
// fournir les deux bases existantes et les deux cases partagées pour la même
// date. null indique une absence vérifiée ; undefined indique une lecture
// incomplète. En particulier une erreur ne devient jamais un horaire général.
import { preparerCasePlanning } from './planningCases'

const inconnu = () => ({ etat: 'inconnu' })
function depuisCase(ligne, source, jour) {
  try {
    const c = preparerCasePlanning(ligne)
    if (c.jour !== jour || c.repriseGeneral) return inconnu()
    if (!c.actif) return { etat: 'repos', source }
    return { etat: 'horaire', source, horaire: { debut: c.debut, fin: c.fin, pause: c.pause, pauseDebut: c.pauseDebut, pauseFin: c.pauseFin } }
  } catch { return inconnu() }
}
function depuisBase(base, source, jour) {
  if (!base || !['horaire', 'repos'].includes(base.etat)) return inconnu()
  if (base.etat === 'repos') return { etat: 'repos', source }
  const h = base.horaire
  // Ne pas inventer une pause inconnue ou des heures absentes.
  try {
    if (!h) return inconnu()
    preparerCasePlanning({ ...h, jour, actif: true, repriseGeneral: false, revision: null })
    return { etat: 'horaire', source, horaire: { ...h } }
  } catch { return inconnu() }
}

export function resoudreCasePlanning({ jour, personnelle, generale, basePersonnelle, baseGenerale }) {
  try { preparerCasePlanning({ jour, actif: false, repriseGeneral: false, revision: null }) } catch { return inconnu() }
  if ([personnelle, generale, basePersonnelle, baseGenerale].some(x => x === undefined)) return inconnu()
  const general = () => generale ? depuisCase(generale, 'general', jour) : depuisBase(baseGenerale, 'general', jour)
  if (personnelle) {
    try {
      const c = preparerCasePlanning(personnelle)
      if (c.jour !== jour) return inconnu()
      return c.repriseGeneral ? general() : depuisCase(c, 'personnel', jour)
    } catch { return inconnu() }
  }
  // Un horaire personnel ou un modèle existant reste prioritaire, même si sa
  // valeur est inconnue ou si c'est un repos : aucune substitution silencieuse.
  if (basePersonnelle !== null) return depuisBase(basePersonnelle, 'personnel', jour)
  return general()
}
