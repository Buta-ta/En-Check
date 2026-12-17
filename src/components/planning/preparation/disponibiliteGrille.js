import { horaireCelluleTransition } from '../../../lib/horaireCellulePlanning'

// Une grille n'est montrée qu'après validation de toutes les personnes et de
// tous les jours demandés : un total partiel ne doit pas paraître complet.
export function grilleTransitionComplete(lecture, personnes, dates) {
  if (lecture?.etat !== 'disponible' || !lecture.personnes || !Array.isArray(personnes) || !Array.isArray(dates) || !dates.length) return false
  return personnes.every(personne => {
    const periode = lecture.personnes[personne.id]
    if (periode?.etat !== 'disponible' || !periode.jours) return false
    return dates.every(date => {
      const jour = periode.jours[date]
      if (jour?.systeme === 'ancien') return true
      if (jour?.systeme !== 'versionne') return false
      const resultat = horaireCelluleTransition({ employee: personne, date }, jour)
      return resultat.etat === 'horaire' || resultat.etat === 'repos'
    })
  })
}
