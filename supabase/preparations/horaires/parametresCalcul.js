// Préparation isolée : ne branche aucun moteur ni client métier.
// Le moteur existant reçoit une seule bascule pour toute sa fenêtre. Ne jamais
// transformer une série datée en cette valeur unique sans vérifier chaque jour.
const DATE = /^\d{4}-\d{2}-\d{2}$/
function dateMs(date) {
  if (typeof date !== 'string' || !DATE.test(date)) throw new Error('Période indisponible')
  const ms = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw new Error('Période indisponible')
  return ms
}
function basculeEnMinutes(bascule) {
  // Une absence connue signifie minuit dans le moteur existant. Une valeur
  // inconnue est traitée séparément et ne passe jamais par cette fonction.
  if (bascule === null) return 0
  if (typeof bascule !== 'string') throw new Error('Paramètres indisponibles')
  const match = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,6}))?$/.exec(bascule)
  if (!match) return null // 24:00 ou valeur inexploitable sans conversion explicite
  if (Number(match[3]) !== 0 || Number(match[4] || 0) !== 0) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function analyserParametresPointage(lecture, { debut, fin }) {
  const a = dateMs(debut), b = dateMs(fin)
  if (b < a || b - a > 365 * 86400000) throw new Error('Période indisponible')
  if (lecture?.etat === 'desactive') return { etat: 'desactive' }
  if (lecture?.etat !== 'disponible' || !lecture.parametresParJour || typeof lecture.parametresParJour !== 'object') throw new Error('Paramètres indisponibles')
  const joursInconnus = [], joursIncompatibles = [], tolerancesParJour = {}, bascules = new Set()
  for (let ms = a; ms <= b; ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10)
    const p = lecture.parametresParJour[date]
    if (!p || !['connu', 'inconnu'].includes(p.etat)) throw new Error('Paramètres indisponibles')
    if (p.etat === 'inconnu') { joursInconnus.push(date); continue }
    if (!['general', 'modele', 'personnel'].includes(p.source) ||
        !(p.tolerance_minutes === null || (Number.isSafeInteger(p.tolerance_minutes) && p.tolerance_minutes >= -2147483648 && p.tolerance_minutes <= 2147483647))) throw new Error('Paramètres indisponibles')
    const minutes = basculeEnMinutes(p.bascule)
    if (minutes === null) joursIncompatibles.push(date)
    else bascules.add(minutes)
    tolerancesParJour[date] = p.tolerance_minutes
  }
  // Ne renvoyer aucune donnée utilisable si une partie de la fenêtre manque.
  if (joursInconnus.length) return { etat: 'incomplet', joursInconnus }
  if (joursIncompatibles.length) return { etat: 'incompatible', raison: 'precision_bascule', joursIncompatibles }
  if (bascules.size !== 1) return { etat: 'incompatible', raison: 'bascules_differentes' }
  return { etat: 'disponible', basculeMinutes: [...bascules][0], tolerancesParJour }
}
