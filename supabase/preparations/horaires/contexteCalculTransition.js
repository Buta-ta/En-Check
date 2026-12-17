// Pont expérimental : n'active aucun écran ni calcul de production.
// Une seule bascule pour toute la période, comme le moteur actuel. Les
// paramètres historiques doivent être fournis explicitement par un lecteur
// autorisé : ils ne sont ni inventés, ni remplacés par des valeurs actuelles.
import { preparerAttendusTransition } from './plansCalcul.js'
import { analyserParametresPointage } from './parametresCalcul.js'
import { revisionValide } from './revisionsTransition.js'

export function preparerContexteCalculTransition(transition, ancienne, periode) {
  const attendus = preparerAttendusTransition(transition, ancienne, periode)
  if (attendus.etat !== 'complet') return attendus

  const parametresParJour = {}
  for (const date of Object.keys(attendus.plansParJour)) {
    const jour = transition.jours[date]
    if (jour.systeme === 'ancien') {
      if (ancienne?.etat !== 'disponible' || !ancienne.parametresParJour ||
          !Object.hasOwn(ancienne.parametresParJour, date)) throw new Error('Paramètres historiques indisponibles')
      parametresParJour[date] = ancienne.parametresParJour[date]
    } else {
      parametresParJour[date] = jour.parametres
    }
  }
  const analyse = analyserParametresPointage({ etat: 'disponible', parametresParJour }, periode)
  if (analyse.etat !== 'disponible') return analyse
  const schedulesParJour = {}, revisionsParJour = {}, joursSansRevisions = []
  for (const [date, plan] of Object.entries(attendus.plansParJour)) {
    const lecture = transition.jours[date]
    revisionsParJour[date] = lecture.systeme === 'versionne'
      ? { systeme: 'versionne', horaire: lecture.horaire?.revision ?? null, parametres: lecture.parametres?.revision ?? null }
      : { systeme: 'ancien', horaire: null, parametres: null }
    if (lecture.systeme !== 'versionne' || !revisionValide(lecture.horaire?.revision, lecture.horaire?.source) ||
        !revisionValide(lecture.parametres?.revision, lecture.parametres?.source)) joursSansRevisions.push(date)
    const tolerance = analyse.tolerancesParJour[date] ?? 15
    // Une valeur négative est acceptée par certains schémas historiques, mais
    // sa signification métier n'est pas définie : ne pas l'interpréter ici.
    if (tolerance < 0) return { etat: 'incompatible', raison: 'tolerance_negative', joursIncompatibles: [date] }
    schedulesParJour[date] = {
      heureArrivee: plan.start_time,
      workDays: [...plan.work_days],
      bascule: analyse.basculeMinutes,
      tolerance,
    }
  }
  return {
    etat: 'complet',
    plansParJour: attendus.plansParJour,
    revisionsParJour,
    // « complètes » signifie uniquement présentes et bien formées ; aucune
    // comparaison avec une autre lecture ou une pause n'a encore été faite.
    revisions: joursSansRevisions.length ? 'non_verifiees' : 'presentes',
    joursSansRevisions,
    // L'heure d'arrivée est choisie dans schedulesParJour, jamais ici.
    scheduleResolved: { bascule: analyse.basculeMinutes },
    schedulesParJour,
  }
}
