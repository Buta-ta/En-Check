/*
 * Préparation isolée : cette fonction ne lit aucune donnée et n'active aucun
 * planning. Chaque lecture doit concerner le même employé et la même date,
 * et déjà tenir compte des dates d'effet avant de lui être transmise.
 *
 * Une lecture a la forme { statut: 'present', jour: {...} },
 * { statut: 'absent' } ou { statut: 'indisponible' }. Seul un lecteur
 * capable de prouver une absence pour son périmètre peut fournir 'absent'.
 * Une ligne serveur manquante ne prouve pas l'absence d'un ancien choix local.
 */
const indisponible = (source) => ({ etat: 'indisponible', source })
const indefini = (source) => ({ etat: 'indefini', source })

function minutes(heure) {
  if (typeof heure !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) return null
  return Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3))
}

function duree(debut, fin) {
  return (fin - debut + 1440) % 1440
}

function valeurDuJour(jour, source) {
  if (!jour || typeof jour !== 'object' || Array.isArray(jour)) return indisponible(source)
  if (jour.etat === 'indefini') return indefini(source)
  if (jour.etat === 'retire') return { etat: 'retire', source, minutes_prevues: 0 }
  if (jour.etat === 'repos') return { etat: 'repos', source }
  if (jour.etat !== 'travail' || typeof jour.pause !== 'boolean') return indisponible(source)

  const debut = minutes(jour.debut)
  const fin = minutes(jour.fin)
  if (debut === null || fin === null || debut === fin) return indisponible(source)

  let pauseMinutes = 0
  if (jour.pause) {
    const pauseDebut = minutes(jour.pause_debut)
    const pauseFin = minutes(jour.pause_fin)
    if (pauseDebut === null || pauseFin === null) return indisponible(source)
    pauseMinutes = duree(pauseDebut, pauseFin)
    if (pauseMinutes === 0 || duree(debut, pauseDebut) + pauseMinutes > duree(debut, fin)) {
      return indisponible(source)
    }
  }

  return {
    etat: 'travail',
    source,
    debut: jour.debut,
    fin: jour.fin,
    pause: jour.pause,
    pause_debut: jour.pause ? jour.pause_debut : null,
    pause_fin: jour.pause ? jour.pause_fin : null,
    minutes_prevues: duree(debut, fin) - pauseMinutes,
  }
}

/**
 * Résout uniquement un jour déjà lu : exception datée, puis semaine employé.
 * La semaine entreprise n'est utilisée que si l'employé la suit explicitement.
 * Le résultat prévu n'est ni un temps pointé ni un calcul d'heures sup.
 */
export function resoudreHorairePrevu({ exception, semaineEmploye, semaineEntreprise } = {}) {
  if (exception?.statut === 'present') {
    // Les exceptions peuvent représenter un horaire, un repos, ou un retrait
    // explicite. Un autre état ne doit pas masquer une lecture incomplète.
    if (exception.jour?.etat === 'entreprise') {
      if (semaineEntreprise?.statut === 'absent') return indefini('entreprise')
      if (semaineEntreprise?.statut !== 'present') return indisponible('entreprise')
      return valeurDuJour(semaineEntreprise.jour, 'entreprise')
    }
    if (!['travail', 'repos', 'retire'].includes(exception.jour?.etat)) return indisponible('exception')
    return valeurDuJour(exception.jour, 'exception')
  }
  if (exception?.statut !== 'absent') return indisponible('exception')

  if (semaineEmploye?.statut === 'absent') return indefini('employe')
  if (semaineEmploye?.statut !== 'present') return indisponible('employe')
  const jourEmploye = semaineEmploye.jour
  if (jourEmploye?.etat !== 'entreprise') return valeurDuJour(jourEmploye, 'employe')

  if (semaineEntreprise?.statut === 'absent') return indefini('entreprise')
  if (semaineEntreprise?.statut !== 'present') return indisponible('entreprise')
  return valeurDuJour(semaineEntreprise.jour, 'entreprise')
}
