const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function daysBetween(debut, fin) {
  if (!ISO_DATE.test(debut || '') || !ISO_DATE.test(fin || '') || fin < debut) return null
  const start = new Date(`${debut}T00:00:00Z`)
  const end = new Date(`${fin}T00:00:00Z`)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
    start.toISOString().slice(0, 10) !== debut || end.toISOString().slice(0, 10) !== fin) return null
  const count = Math.floor((end - start) / 86400000) + 1
  if (!Number.isFinite(count) || count < 1 || count > 366) return null
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(start.getTime() + i * 86400000)
    return date.toISOString().slice(0, 10)
  })
}

function normalizeDay(day) {
  if (!day || !Number.isInteger(day.jour) || day.jour < 1 || day.jour > 7) return null
  if (day.etat === 'indefini') return { etat: 'indefini' }
  if (day.etat === 'repos') return { etat: 'repos' }
  if (day.etat !== 'travail' || typeof day.pause !== 'boolean' ||
    !ISO_TIME.test(day.debut || '') || !ISO_TIME.test(day.fin || '') || day.debut === day.fin) return null
  let span = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const duration = (a, b) => (b - a + 1440) % 1440
  if (day.pause) {
    if (!ISO_TIME.test(day.pause_debut || '') || !ISO_TIME.test(day.pause_fin || '') || day.pause_debut === day.pause_fin ||
      duration(span(day.debut), span(day.pause_debut)) + duration(span(day.pause_debut), span(day.pause_fin)) > duration(span(day.debut), span(day.fin))) return null
  } else if (day.pause_debut != null || day.pause_fin != null) return null
  return {
    etat: 'travail',
    debut: day.debut,
    fin: day.fin,
    pause: day.pause,
    pause_debut: day.pause ? day.pause_debut : null,
    pause_fin: day.pause ? day.pause_fin : null,
  }
}

export function appliquerExceptionHoraireAuPlanning(planning, jour, date) {
  if (!jour || jour.statut === 'absent') return planning
  if (jour.statut !== 'present') throw new Error('Exception horaire indisponible')
  // « Indéfini » est un choix explicite de suivre l'horaire d'entreprise,
  // pas une autorisation de retomber sur l'affectation récurrente du salarié.
  // Le moteur central peut alors chercher la grille générale de l'entreprise.
  if (jour.etat === 'indefini') return null
  if (jour.etat === 'retire') {
    // Un retrait daté masque bien l'affectation récurrente pour les calculs
    // horaires, mais reste distinct d'un jour de repos dans les données Planning.
    return { is_active: true, use_custom_hours: true, schedule_id: null,
      custom_start_time: '00:00:00', custom_end_time: '00:01:00',
      custom_has_break: false, custom_break_start: null, custom_break_end: null,
      custom_work_days: [], exception_date_etat: 'retire' }
  }
  if (jour.etat === 'repos') {
    return { is_active: true, use_custom_hours: true, schedule_id: null,
      custom_start_time: '00:00:00', custom_end_time: '00:01:00',
      custom_has_break: false, custom_break_start: null, custom_break_end: null,
      custom_work_days: [] }
  }
  const workDay = isoDayNumber(date)
  if (!workDay) throw new Error('Date d’exception horaire invalide')
  const horaire = normalizeDay({
    ...jour,
    jour: workDay,
  })
  if (!horaire || horaire.etat !== 'travail') throw new Error('Exception horaire datée invalide')
  return { is_active: true, use_custom_hours: true, schedule_id: null,
    custom_start_time: `${horaire.debut}:00`, custom_end_time: `${horaire.fin}:00`,
    custom_has_break: horaire.pause,
    custom_break_start: horaire.pause ? `${horaire.pause_debut}:00` : null,
    custom_break_end: horaire.pause ? `${horaire.pause_fin}:00` : null,
    custom_work_days: [workDay] }
}

function isoDayNumber(date) {
  if (!ISO_DATE.test(date || '')) return null
  const d = new Date(`${date}T00:00:00Z`)
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null
  const weekday = d.getUTCDay()
  return weekday || 7
}

// Le lecteur est partagé par Planning, Pointages, les heures sup et les modales.
// Une requête par personne lancée à huit de front, puis relancée sur un rendu,
// épuise les connexions du navigateur. On borne globalement et on fusionne les
// lectures identiques qui se chevauchent.
const RPC_MAX_EN_VOL = 2
let rpcActifs = 0
const fileRpc = []
const rpcEnCoursParClient = new WeakMap()

async function avecLimiteRpc(action) {
  if (rpcActifs < RPC_MAX_EN_VOL && fileRpc.length === 0) {
    rpcActifs += 1
  } else {
    await new Promise((resolve) => fileRpc.push(resolve))
  }
  try {
    return await action()
  } finally {
    const suivant = fileRpc.shift()
    if (suivant) suivant()
    else rpcActifs -= 1
  }
}

function rpcCoalesce(client, nom, parametres) {
  let requetes = rpcEnCoursParClient.get(client)
  if (!requetes) {
    requetes = new Map()
    rpcEnCoursParClient.set(client, requetes)
  }
  const cle = `${nom}:${JSON.stringify(parametres)}`
  if (requetes.has(cle)) return requetes.get(cle)
  const requete = avecLimiteRpc(() => client.rpc(nom, parametres))
    .finally(() => requetes.delete(cle))
  requetes.set(cle, requete)
  return requete
}

async function enLots(items, taille, action) {
  const result = []
  for (let i = 0; i < items.length; i += taille) {
    result.push(...await Promise.all(items.slice(i, i + taille).map(action)))
  }
  return result
}

/**
 * Charge en mode strict les exceptions partagées et, pour les dates marquées
 * « entreprise », la version entreprise effective. Une erreur ne devient jamais
 * une absence : l'employé concerné reçoit statut indisponible.
 */
export async function chargerExceptionsHoraireDatees(client, employes, debut, fin) {
  const dates = daysBetween(debut, fin)
  if (!dates) throw new Error('Plage de dates invalide pour les exceptions horaires')
  const personnes = (employes || []).filter((e) => e?.id && e?.enterprise_id)
  const parEmploye = Object.fromEntries(personnes.map((e) => [e.id, { statut: 'chargement', jours: {} }]))

  const lectures = await enLots(personnes, 8, async (employe) => {
    try {
      const { data, error } = await rpcCoalesce(client, 'encheck_horaire_exception_datee_lire', {
        p_enterprise: employe.enterprise_id,
        p_employee: employe.id,
        p_du: debut,
        p_au: fin,
      })
      if (error) throw error
      if (!data || data.complet !== true || data.du !== debut || data.au !== fin ||
        !Array.isArray(data.jours) || data.jours.length !== dates.length) throw new Error('Lecture de plage incomplète')
      const jours = {}
      for (let i = 0; i < dates.length; i += 1) {
        const lu = data.jours[i]
        if (!lu || lu.date !== dates[i] || !['absent', 'present'].includes(lu.statut) ||
          !Number.isInteger(lu.revision) || lu.revision < 0) throw new Error('Jour lu invalide')
        if (lu.statut === 'absent') {
          jours[lu.date] = { statut: 'absent', revision: 0 }
          continue
        }
        const exception = lu.exception
        if (!exception || !['travail', 'repos', 'entreprise', 'retire'].includes(exception.etat)) throw new Error('Exception illisible')
        if (exception.etat === 'travail') {
          const horaire = normalizeDay({
            jour: isoDayNumber(lu.date), etat: 'travail',
            debut: exception.horaire?.debut, fin: exception.horaire?.fin,
            pause: exception.horaire?.pause,
            pause_debut: exception.horaire?.pause_debut, pause_fin: exception.horaire?.pause_fin,
          })
          if (!horaire || horaire.etat !== 'travail') throw new Error('Horaire daté invalide')
          jours[lu.date] = { statut: 'present', revision: lu.revision, source: 'exception', ...horaire }
        } else if (exception.horaire != null) {
          throw new Error('Exception sans horaire attendue')
        } else if (exception.etat === 'repos') {
          jours[lu.date] = { statut: 'present', revision: lu.revision, source: 'exception', etat: 'repos' }
        } else if (exception.etat === 'retire') {
          jours[lu.date] = { statut: 'present', revision: lu.revision, source: 'exception', etat: 'retire' }
        } else {
          jours[lu.date] = { statut: 'a_resoudre_entreprise', revision: lu.revision }
        }
      }
      const exceptionsCompte = data.jours.filter((lu) => lu.statut === 'present').length
      if (!Number.isInteger(data.nombre_exceptions) || data.nombre_exceptions !== exceptionsCompte) {
        throw new Error('Compte des exceptions datées incohérent')
      }
      return { employe, jours, erreur: null }
    } catch (erreur) {
      return { employe, jours: null, erreur }
    }
  })

  for (const lecture of lectures) {
    if (lecture.erreur) {
      parEmploye[lecture.employe.id] = { statut: 'indisponible', jours: {}, erreur: lecture.erreur }
      continue
    }
    parEmploye[lecture.employe.id] = { statut: 'disponible', jours: lecture.jours }
  }

  const besoinsEntreprise = []
  for (const lecture of lectures) {
    if (lecture.erreur) continue
    for (const [date, jour] of Object.entries(lecture.jours)) {
      if (jour.statut === 'a_resoudre_entreprise') besoinsEntreprise.push({
        employeId: lecture.employe.id,
        enterpriseId: lecture.employe.enterprise_id,
        date,
        revision: jour.revision,
      })
    }
  }
  const cles = [...new Set(besoinsEntreprise.map((b) => `${b.enterpriseId}:${b.date}`))]
  const versions = new Map()
  await enLots(cles, 12, async (cle) => {
    const separator = cle.lastIndexOf(':')
    const enterpriseId = cle.slice(0, separator)
    const date = cle.slice(separator + 1)
    try {
      const { data, error } = await rpcCoalesce(client, 'encheck_semaine_entreprise_version_lire', {
        p_enterprise: enterpriseId,
        p_jour: date,
      })
      if (error) throw error
      if (!data || typeof data.revision_historique !== 'string' || !/^\d+$/.test(data.revision_historique)) throw new Error('Historique entreprise illisible')
      if (data.version !== null && (!data.version || !Array.isArray(data.version.jours) || data.version.jours.length !== 7)) throw new Error('Version entreprise incomplète')
      versions.set(cle, { data, erreur: null })
    } catch (erreur) {
      versions.set(cle, { data: null, erreur })
    }
  })

  for (const besoin of besoinsEntreprise) {
    const employee = parEmploye[besoin.employeId]
    const cle = `${besoin.enterpriseId}:${besoin.date}`
    const lecture = versions.get(cle)
    if (!lecture || lecture.erreur) {
      employee.statut = 'indisponible'
      employee.erreur = lecture?.erreur || new Error('Historique entreprise indisponible')
      employee.jours = {}
      continue
    }
    const version = lecture.data.version
    if (!version) {
      employee.jours[besoin.date] = { statut: 'present', revision: besoin.revision, source: 'entreprise', etat: 'indefini' }
      continue
    }
    const index = isoDayNumber(besoin.date) - 1
    const entrepriseJour = version.jours[index]
    if (!entrepriseJour || entrepriseJour.jour !== index + 1) {
      employee.statut = 'indisponible'
      employee.erreur = new Error('Jour entreprise invalide')
      employee.jours = {}
      continue
    }
    if (entrepriseJour.etat === 'indefini') {
      employee.jours[besoin.date] = { statut: 'present', revision: besoin.revision, source: 'entreprise', etat: 'indefini' }
      continue
    }
    if (entrepriseJour.etat === 'repos') {
      employee.jours[besoin.date] = { statut: 'present', revision: besoin.revision, source: 'entreprise', etat: 'repos' }
      continue
    }
    const horaire = normalizeDay({
      jour: index + 1, etat: entrepriseJour.etat,
      debut: entrepriseJour.debut, fin: entrepriseJour.fin,
      pause: entrepriseJour.pause,
      pause_debut: entrepriseJour.pause_debut, pause_fin: entrepriseJour.pause_fin,
    })
    if (!horaire || horaire.etat !== 'travail') {
      employee.statut = 'indisponible'
      employee.erreur = new Error('Horaire entreprise invalide')
      employee.jours = {}
      continue
    }
    employee.jours[besoin.date] = { statut: 'present', revision: besoin.revision, source: 'entreprise', ...horaire }
  }

  return { du: debut, au: fin, parEmploye }
}
