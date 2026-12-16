// Préparation uniquement : ce pont n'est pas raccordé au moteur de production.
// Il ne résout ni les retards, ni la bascule, ni les pauses de Pointage.
// Un calcul complet ne doit jamais transformer un jour inconnu en repos.
import { semaineVide, validerSemaine } from '../../../src/components/planning/preparation/semaine.js'

function bornes(debut, fin) {
  const format = /^\d{4}-\d{2}-\d{2}$/
  const dateValide = d => typeof d === 'string' && format.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
  if (!dateValide(debut) || !dateValide(fin)) throw new Error('Période indisponible')
  const a = Date.parse(`${debut}T00:00:00Z`), b = Date.parse(`${fin}T00:00:00Z`)
  if (b < a || b - a > 365 * 86400000) throw new Error('Période indisponible')
  return { a, b }
}

export function preparerPlansCalcul(lecture, { debut, fin }) {
  const { a, b } = bornes(debut, fin)
  if (lecture?.etat === 'desactive') return { etat: 'desactive' }
  if (lecture?.etat !== 'disponible' || !lecture.jours || typeof lecture.jours !== 'object') throw new Error('Planning incomplet')
  const plansParJour = {}, joursInconnus = []
  for (let temps = a; temps <= b; temps += 86400000) {
    const date = new Date(temps).toISOString().slice(0, 10)
    const jour = lecture.jours[date]
    if (!jour || !['inconnu', 'repos', 'connu'].includes(jour.etat)) throw new Error('Planning incomplet')
    if (jour.etat === 'inconnu') { joursInconnus.push(date); continue }
    if (jour.etat === 'repos') {
      // Objet explicite et non null : pas de repli sur un horaire courant.
      plansParJour[date] = { work_days: [], start_time: null, end_time: null, has_break: false, break_start: null, break_end: null }
      continue
    }
    const plan = jour.plan
    const iso = new Date(temps).getUTCDay() || 7
    if (!plan || !Array.isArray(plan.work_days) || plan.work_days.length !== 1 || plan.work_days[0] !== iso || typeof plan.has_break !== 'boolean') throw new Error('Planning incomplet')
    const semaine = semaineVide()
    semaine[iso - 1] = { jour: iso, actif: true, debut: plan.start_time, fin: plan.end_time, pause: plan.has_break, pauseDebut: plan.break_start, pauseFin: plan.break_end }
    if (validerSemaine(semaine).length || (!plan.has_break && (plan.break_start != null || plan.break_end != null))) throw new Error('Planning incomplet')
    plansParJour[date] = { ...plan, work_days: [...plan.work_days] }
  }
  if (joursInconnus.length) return { etat: 'incomplet', joursInconnus }
  return { etat: 'complet', plansParJour }
}

// Assemblage des HEURES ATTENDUES uniquement. Pour les dates marquées
// « ancien », l'appelant doit fournir explicitement la lecture héritée ; un
// trou n'est ni du repos ni une invitation à relire l'horaire courant.
// Ce n'est pas un raccordement du calcul complet des pointages (bascule,
// retards et frontières de période restent à traiter séparément).
export function preparerAttendusTransition(transition, ancienne, { debut, fin }) {
  const { a, b } = bornes(debut, fin)
  if (transition?.etat === 'desactive') return { etat: 'desactive' }
  if (transition?.etat !== 'disponible' || !transition.jours || typeof transition.jours !== 'object') throw new Error('Planning incomplet')
  const jours = {}; let versionneVu = false
  for (let ms = a; ms <= b; ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10), source = transition.jours[date]
    if (!source || !['ancien', 'versionne'].includes(source.systeme)) throw new Error('Planning incomplet')
    if (source.systeme === 'ancien') {
      if (versionneVu) throw new Error('Planning incomplet')
      if (ancienne?.etat !== 'disponible' || !ancienne.jours || !Object.hasOwn(ancienne.jours, date)) throw new Error('Planning historique indisponible')
      jours[date] = ancienne.jours[date]
    } else {
      versionneVu = true
      // Même si une ancienne lecture est disponible pour la même date, elle
      // ne remplace jamais une donnée nouvelle manquante ou inconnue.
      jours[date] = source.horaire
    }
  }
  return preparerPlansCalcul({ etat: 'disponible', jours }, { debut, fin })
}
