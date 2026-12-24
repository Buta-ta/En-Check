const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const ETATS_PUBLICATION = new Set(['travail', 'repos', 'absence', 'conge', 'ferie', 'pause', 'sans_horaire'])

function dateValide(date) {
  if (!ISO_DATE.test(date || '')) return false
  const value = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date
}

function heureValide(value) {
  return ISO_TIME.test(typeof value === 'string' ? value.slice(0, 5) : '')
}

function minutes(value) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
}

function duree(debut, fin) {
  return (minutes(fin) - minutes(debut) + 1440) % 1440
}

function libelle(value, fallback = null, max = 80) {
  const clean = typeof value === 'string' ? value.trim().slice(0, max) : ''
  return clean || fallback
}

function heureCourte(value) {
  return typeof value === 'string' ? value.slice(0, 5) : ''
}

/**
 * Convertit exactement l'état d'une case du Planning en donnée publiée pour
 * l'espace employé. Aucun identifiant de modèle n'est conservé : seules les
 * heures effectivement affichées, les pauses et l'état du jour sont transmis.
 */
export function creerJourPublicationPlanning(shift, date, titreCarte = '') {
  if (!dateValide(date)) throw new Error('Date de planning invalide')
  if (!shift) return { date, etat: 'sans_horaire' }
  if (shift.isScheduleUnavailable || shift.isTransitionIndisponible || shift.isScheduleUndefined) {
    throw new Error('Horaire indisponible ou non résolu')
  }

  const titrePersonnalise = libelle(titreCarte, null, 60)
  const ferie = libelle(shift.holiday?.name, null, 80)

  if (shift.isAbsence) {
    return { date, etat: 'absence', titre: titrePersonnalise || libelle(shift.label || shift.name, 'Absence', 80), ...(ferie ? { ferie } : {}) }
  }
  if (shift.isLeave) {
    return { date, etat: 'conge', titre: titrePersonnalise || libelle(shift.label || shift.name, 'Congé', 80), ...(ferie ? { ferie } : {}) }
  }
  if (shift.isRest) {
    return { date, etat: 'repos', titre: titrePersonnalise || libelle(shift.label || shift.name, 'Repos', 80), ...(ferie ? { ferie } : {}) }
  }
  if (shift.isHolidayOnly || (shift.isHoliday && !heureValide(heureCourte(shift.start_time)))) {
    return { date, etat: 'ferie', titre: titrePersonnalise || libelle(shift.holiday?.name || shift.label || shift.name, 'Jour férié', 80) }
  }
  if (shift.isPauseOnly) {
    const debut = heureCourte(shift.start_time || shift.break_start)
    const fin = heureCourte(shift.end_time || shift.break_end)
    if (!heureValide(debut) || !heureValide(fin) || debut === fin) {
      throw new Error('Horaire de pause invalide')
    }
    return { date, etat: 'pause', debut, fin, titre: titrePersonnalise || libelle(shift.label || shift.name, 'Pause', 60) }
  }

  const debut = heureCourte(shift.start_time)
  const fin = heureCourte(shift.end_time)
  if (!heureValide(debut) || !heureValide(fin) || debut === fin) {
    throw new Error('Heure de début ou de fin invalide')
  }
  if (typeof shift.has_break !== 'boolean') throw new Error('État de la pause indisponible')

  const pause = shift.has_break
  const pauseDebut = pause ? heureCourte(shift.break_start) : null
  const pauseFin = pause ? heureCourte(shift.break_end) : null
  if (pause) {
    if (!heureValide(pauseDebut) || !heureValide(pauseFin) || pauseDebut === pauseFin ||
      duree(debut, pauseDebut) + duree(pauseDebut, pauseFin) > duree(debut, fin)) {
      throw new Error('Horaire de pause invalide ou hors du service')
    }
  }

  return {
    date,
    etat: 'travail',
    debut,
    fin,
    pause,
    ...(pause ? { pause_debut: pauseDebut, pause_fin: pauseFin } : {}),
    titre: titrePersonnalise || libelle(shift.label || shift.name, 'Horaire', 60),
    ...(ferie ? { ferie } : {}),
  }
}

/** Lit les snapshots publiés de la semaine pour les collaborateurs accessibles à l'admin. */
export async function chargerPublicationsPlanningAdmin(client, debut, fin, personnes = []) {
  if (!client?.rpc || !dateValide(debut) || !dateValide(fin) || debut > fin || personnes.length > 2000) {
    throw new Error('Plage ou périmètre invalide pour les publications Planning')
  }
  const { data, error } = await client.rpc('encheck_planning_publications_admin_lire', {
    p_du: debut,
    p_au: fin,
    p_personnes: personnes.map(({ enterprise_id, employee_id, id }) => ({ enterprise_id, employee_id: employee_id || id })),
  })
  if (error) throw error
  if (!data || data.complet !== true || data.du !== debut || data.au !== fin || !Array.isArray(data.publications)) {
    throw new Error('Lecture des publications Planning incomplète')
  }

  const publications = {}
  for (const publication of data.publications) {
    if (!publication || typeof publication.enterprise_id !== 'string' || typeof publication.employee_id !== 'string' ||
      !Number.isInteger(publication.revision) || publication.revision < 1 || !Array.isArray(publication.jours) || publication.jours.length !== 7) {
      throw new Error('Instantané publié invalide')
    }
    const jours = publication.jours.map(normaliserJourPublicationPlanning)
    const attendu = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(`${debut}T00:00:00Z`)
      date.setUTCDate(date.getUTCDate() + index)
      return date.toISOString().slice(0, 10)
    })
    if (jours.some((jour, index) => !jour || jour.date !== attendu[index])) throw new Error('La semaine publiée est incomplète ou désordonnée')
    const cle = `${publication.enterprise_id}:${publication.employee_id}`
    if (publications[cle]) throw new Error('Publication Planning dupliquée')
    publications[cle] = { revision: publication.revision, publieLe: publication.publie_le || null, jours }
  }
  return publications
}

/** Valide et normalise une journée renvoyée à l'employé par la RPC protégée. */
export function normaliserJourPublicationPlanning(jour) {
  if (!jour || typeof jour !== 'object' || !dateValide(jour.date) || !ETATS_PUBLICATION.has(jour.etat)) return null
  const resultat = { date: jour.date, etat: jour.etat }
  if (jour.etat === 'travail' || jour.etat === 'pause') {
    const debut = heureCourte(jour.debut)
    const fin = heureCourte(jour.fin)
    if (!heureValide(debut) || !heureValide(fin) || debut === fin) return null
    resultat.debut = debut
    resultat.fin = fin
    if (jour.etat === 'travail') {
      if (typeof jour.pause !== 'boolean') return null
      resultat.pause = jour.pause
      if (jour.pause) {
        const pauseDebut = heureCourte(jour.pause_debut)
        const pauseFin = heureCourte(jour.pause_fin)
        if (!heureValide(pauseDebut) || !heureValide(pauseFin) || pauseDebut === pauseFin ||
          duree(debut, pauseDebut) + duree(pauseDebut, pauseFin) > duree(debut, fin)) return null
        resultat.pause_debut = pauseDebut
        resultat.pause_fin = pauseFin
      }
    }
  } else if (jour.pause != null || jour.debut != null || jour.fin != null ||
    jour.pause_debut != null || jour.pause_fin != null) {
    return null
  }

  if (jour.titre != null) {
    if (typeof jour.titre !== 'string' || jour.titre.length > 80) return null
    resultat.titre = jour.titre
  }
  if (jour.ferie != null) {
    if (typeof jour.ferie !== 'string' || jour.ferie.length > 80) return null
    resultat.ferie = jour.ferie
  }
  if (jour.revision != null) {
    if (!Number.isInteger(jour.revision) || jour.revision < 1) return null
    resultat.revision = jour.revision
  }
  if (jour.publie_le != null) {
    if (typeof jour.publie_le !== 'string' || Number.isNaN(Date.parse(jour.publie_le))) return null
    resultat.publie_le = jour.publie_le
  }
  return resultat
}

/** Lit uniquement le planning publié pour la session employé courante. */
export async function chargerPlanningPublieEmploye(client, debut, fin) {
  if (!client?.rpc || !dateValide(debut) || !dateValide(fin) || debut > fin) {
    throw new Error('Plage invalide pour le planning publié')
  }
  const { data, error } = await client.rpc('encheck_employee_planning_publications_lire', {
    p_du: debut,
    p_au: fin,
  })
  if (error) throw error
  if (!data || data.complet !== true || data.du !== debut || data.au !== fin || !Array.isArray(data.jours)) {
    throw new Error('Lecture du planning publié incomplète')
  }

  const jours = {}
  for (const brut of data.jours) {
    const jour = normaliserJourPublicationPlanning(brut)
    if (!jour || jour.date < debut || jour.date > fin || jours[jour.date]) {
      throw new Error('Une journée publiée est invalide ou dupliquée')
    }
    jours[jour.date] = jour
  }
  return jours
}
