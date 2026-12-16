// Modèle de semaine préparatoire : aucune écriture ni activation applicative.
// Les journées fermées ne comportent aucun horaire métier.
export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const HEURE = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const minutes = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
const ecart = (a, b) => (minutes(b) - minutes(a) + 1440) % 1440
const hhmm = h => typeof h === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::00(?:\.0+)?)?$/.test(h) ? h.slice(0, 5) : ''

export function semaineVide() {
  return JOURS.map((_, i) => ({ jour: i + 1, actif: false, debut: '', fin: '', pause: false, pauseDebut: '', pauseFin: '' }))
}

// Une ancienne plage unique est recopiée exactement sur les jours explicitement
// enregistrés ; aucune journée ou heure manquante n'est supposée.
export function semaineDepuisAncien({ start_time, end_time, work_days, has_break, break_start, break_end } = {}) {
  if (!Array.isArray(work_days) || !work_days.every(j => Number.isInteger(j) && j >= 1 && j <= 7) || new Set(work_days).size !== work_days.length) return null
  const jours = work_days
  return semaineVide().map(j => jours.includes(j.jour) ? {
    ...j, actif: true, debut: hhmm(start_time), fin: hhmm(end_time), pause: typeof has_break === 'boolean' ? has_break : null,
    pauseDebut: has_break === true ? hhmm(break_start) : '', pauseFin: has_break === true ? hhmm(break_end) : '',
  } : j)
}

export function copierJour(semaine, source, cibles) {
  const modele = semaine.find(j => j.jour === source)
  if (!modele || !Array.isArray(cibles)) return semaine
  return semaine.map(j => cibles.includes(j.jour) && j.jour !== source ? { ...modele, jour: j.jour } : { ...j })
}

export function validerSemaine(semaine) {
  const erreurs = []
  if (!Array.isArray(semaine) || semaine.length !== 7 || new Set(semaine.map(j => j?.jour)).size !== 7 || !semaine.every(j => j && Number.isInteger(j.jour) && j.jour >= 1 && j.jour <= 7 && typeof j.actif === 'boolean')) {
    return ['La semaine doit contenir les sept jours, une seule fois chacun.']
  }
  for (const j of semaine) {
    if (!j.actif) continue
    const nom = JOURS[j.jour - 1]
    if (!HEURE.test(j.debut || '') || !HEURE.test(j.fin || '') || j.debut === j.fin) {
      erreurs.push(`${nom} : indiquez un début et une fin différents.`)
      continue
    }
    if (typeof j.pause !== 'boolean') { erreurs.push(`${nom} : précisez si une pause est prévue.`); continue }
    if (j.pause) {
      if (!HEURE.test(j.pauseDebut || '') || !HEURE.test(j.pauseFin || '') || j.pauseDebut === j.pauseFin) {
        erreurs.push(`${nom} : indiquez le début et la fin de la pause.`)
      } else if (ecart(j.debut, j.pauseDebut) + ecart(j.pauseDebut, j.pauseFin) > ecart(j.debut, j.fin)) {
        erreurs.push(`${nom} : la pause doit être comprise dans les horaires.`)
      }
    }
  }
  return erreurs
}

// Canonicalisation uniquement après validation ; jamais de valeur implicite.
export function preparerSemaine(semaine) {
  const erreurs = validerSemaine(semaine)
  if (erreurs.length) return { erreurs, jours: null }
  return { erreurs: [], jours: [...semaine].sort((a, b) => a.jour - b.jour).map(j => j.actif ? {
    jour: j.jour, actif: true, debut: j.debut, fin: j.fin, pause: j.pause,
    pauseDebut: j.pause ? j.pauseDebut : null, pauseFin: j.pause ? j.pauseFin : null,
  } : { jour: j.jour, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null }) }
}
