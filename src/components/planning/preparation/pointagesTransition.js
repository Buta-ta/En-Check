// Raccordement de recette, pas une autorisation de mise en production. Les
// fenêtres débordent l'écran pour ne pas couper une garde à minuit ou en fin
// de mois. Toute lecture ou source incertaine est une erreur, jamais une
// journée vide. Les RPC préparatoires ne sont pas déployées.
import { resoudrePointagesJournee } from '../../../services/hoursCalculator'
import { construirePauses, estPausePresumee, minutesPausesDeductibles } from '../../../services/pausesService'
import { getPartsLocaux, isValidTimezone } from '../../../utils/timezoneUtils'
import { optionsPointagesTransition } from './optionsPointagesTransition'
import { grouperPersonnesTransition } from './useLecturesTransitionPlanning'
import { chargerTransitionsGrille } from '../../../../supabase/preparations/horaires/semainesVersions'

const JOUR_MS = 86400000
function dateValide(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Période de pointages indisponible')
  const n = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== date) throw new Error('Période de pointages indisponible')
  return n
}
const decaler = (n, jours) => new Date(n + jours * JOUR_MS).toISOString().slice(0, 10)

export function fenetrePointagesTransition(debut, fin) {
  const a = dateValide(debut), b = dateValide(fin)
  if (b < a) throw new Error('Période de pointages indisponible')
  // Sept jours = limite maximale acceptée par la RPC de session ; la marge
  // supplémentaire couvre les décalages de fuseau et la veille des entrées.
  const resultat = { debutBadges: decaler(a, -9), finBadgesExclusive: decaler(b, 10), debutLectures: decaler(a, -11), finLectures: decaler(b, 11) }
  if ((dateValide(resultat.finLectures) - dateValide(resultat.debutLectures)) / JOUR_MS > 61) throw new Error('Période de pointages indisponible')
  return resultat
}

// Pagination et compte exact par groupe : une page tronquée ou un total qui
// change est refusé. Le compte porte seulement sur les lignes visibles et la
// pagination ne fournit pas un snapshot transactionnel : ni RLS ni une course
// à total inchangé ne permettent ici de conclure à une lecture complète.
export async function chargerBadgesTransition(client, { employeeIds, debut, fin, colonnes }) {
  if (!Array.isArray(employeeIds)) throw new Error('Pointages indisponibles')
  const ids = new Set(employeeIds)
  if (!client || ids.size !== employeeIds.length || employeeIds.some(id => typeof id !== 'string' || !id.trim()) || typeof colonnes !== 'string' || !colonnes) throw new Error('Pointages indisponibles')
  const fenetre = fenetrePointagesTransition(debut, fin)
  const badges = [], vus = new Set()
  for (let i = 0; i < employeeIds.length; i += 100) {
    const groupe = employeeIds.slice(i, i + 100)
    let fini = false, total = null, nombre = 0
    for (let page = 0; page < 200; page++) {
      let resultat
      try {
        resultat = await client.from('attendances').select(colonnes, { count: 'exact' }).in('employee_id', groupe)
          .gte('check_time', `${fenetre.debutBadges}T00:00:00Z`).lt('check_time', `${fenetre.finBadgesExclusive}T00:00:00Z`)
          .order('check_time', { ascending: true }).order('id', { ascending: true }).range(page * 500, page * 500 + 499)
      } catch { throw new Error('Pointages indisponibles') }
      if (resultat?.error || !Array.isArray(resultat?.data) || resultat.data.length > 500 ||
          !Number.isSafeInteger(resultat.count) || resultat.count < 0 || (total !== null && total !== resultat.count)) throw new Error('Pointages indisponibles')
      total = resultat.count
      nombre += resultat.data.length
      if (nombre > total || (resultat.data.length < 500 && nombre !== total)) throw new Error('Pointages indisponibles')
      for (const badge of resultat.data) {
        if (!groupe.includes(badge?.employee_id) || !badge.id || vus.has(badge.id)) throw new Error('Pointages indisponibles')
        vus.add(badge.id); badges.push(badge)
      }
      if (nombre === total) { fini = true; break }
    }
    if (!fini) throw new Error('Pointages indisponibles')
  }
  return badges
}

export async function chargerLecturesPointagesTransition(client, { personnes, debut, fin }) {
  const fenetre = fenetrePointagesTransition(debut, fin)
  const groupes = grouperPersonnesTransition(personnes)
  const reponses = await Promise.all(groupes.map(groupe => chargerTransitionsGrille(client, {
    ...groupe, debut: fenetre.debutLectures, fin: fenetre.finLectures,
  })))
  return Object.assign(Object.create(null), ...reponses)
}

// Les pauses peuvent commencer après minuit alors que la session appartient à
// la veille. Lire la même marge que les badges, avec pagination déterministe
// et périmètre d'entreprise contrôlé. La RPC ne fournit pas un snapshot partagé
// avec les badges : une course multi-appareil reste possible.
export async function chargerPausesPointagesTransition(client, { personnes, debut, fin }) {
  const fenetre = fenetrePointagesTransition(debut, fin)
  const groupes = grouperPersonnesTransition(personnes)
  const parEntreprise = new Map()
  for (const { enterpriseId, employeeIds } of groupes) {
    if (!parEntreprise.has(enterpriseId)) parEntreprise.set(enterpriseId, new Set())
    for (const id of employeeIds) parEntreprise.get(enterpriseId).add(id)
  }
  if (!client || typeof client.rpc !== 'function') throw new Error('Pauses indisponibles')
  const resultats = Object.create(null), vus = new Set()
  for (const [enterpriseId, ids] of parEntreprise) {
    let fini = false, total = null, nombre = 0
    for (let page = 0; page < 200; page++) {
      let resultat
      try {
        resultat = await client.rpc('encheck_pauses_lire', {
          p_enterprise: enterpriseId, p_du: fenetre.debutBadges, p_au: fenetre.finBadgesExclusive,
        }, { count: 'exact' }).order('jour', { ascending: true }).order('id', { ascending: true }).range(page * 500, page * 500 + 499)
      } catch { throw new Error('Pauses indisponibles') }
      if (resultat?.error || !Array.isArray(resultat?.data) || resultat.data.length > 500 || !Number.isSafeInteger(resultat.count) || resultat.count < 0 || (total !== null && total !== resultat.count)) throw new Error('Pauses indisponibles')
      total = resultat.count
      nombre += resultat.data.length
      if (nombre > total || (resultat.data.length < 500 && nombre !== total)) throw new Error('Pauses indisponibles')
      for (const ligne of resultat.data) {
        const employeeId = ligne?.employe_id || ligne?.employee_id
        if (!ligne?.id || ligne.enterprise_id !== enterpriseId || !employeeId || vus.has(ligne.id)) throw new Error('Pauses indisponibles')
        vus.add(ligne.id)
        if (!ids.has(employeeId)) continue
        const debut = ligne.debut && Date.parse(ligne.debut)
        const fin = ligne.fin && Date.parse(ligne.fin)
        if (typeof ligne.jour !== 'string' || ligne.jour < fenetre.debutBadges || ligne.jour > fenetre.finBadgesExclusive ||
            !Number.isFinite(debut) || (ligne.fin != null && (!Number.isFinite(fin) || fin <= debut)) ||
            !['reelle', 'presumee', 'validee', 'ecartee'].includes(ligne.statut) || !['pointee', 'presumee', 'admin'].includes(ligne.source)) throw new Error('Pauses indisponibles')
        if (!resultats[employeeId]) resultats[employeeId] = []
        resultats[employeeId].push(ligne)
      }
      if (nombre === total) { fini = true; break }
    }
    if (!fini) throw new Error('Pauses indisponibles')
  }
  for (const id of Object.keys(resultats)) resultats[id] = construirePauses(resultats[id]).paies
  return resultats
}

// Une fenêtre de lecture peut contenir plusieurs jours et plusieurs sessions.
// Ne déduire de cette journée que les pauses entièrement contenues dans une
// paire réelle de cette journée. Un chevauchement partiel ou deux pauses
// superposées sont ambigus : refuser plutôt que déduire deux fois ou inventer
// une répartition. Les règles de statut et de double comptage restent celles
// du service commun des pauses.
export function pausesDesPairesVersionnees(pauses, paires, badges, toleranceMinutes) {
  if (!Array.isArray(pauses) || !Array.isArray(paires) || !Array.isArray(badges)) throw new Error('Pauses indisponibles')
  const retenues = [], intervalles = []
  for (const pause of pauses) {
    if (!pause || !['reelle', 'presumee', 'validee', 'ecartee'].includes(pause.statut) || !['pointee', 'presumee', 'admin'].includes(pause.source)) throw new Error('Pauses indisponibles')
    if (pause.statut === 'ecartee' || (estPausePresumee(pause) && pause.statut !== 'validee')) continue
    if (!(pause.finISO || pause.fin)) throw new Error('Pause ouverte : total indisponible')
    const debutBrut = pause.debutISO || pause.debut, finBrut = pause.finISO || pause.fin
    const debut = debutBrut ? new Date(debutBrut).getTime() : NaN
    const fin = finBrut ? new Date(finBrut).getTime() : NaN
    if (!Number.isFinite(debut) || !Number.isFinite(fin) || fin <= debut) throw new Error('Pauses indisponibles')
    const chevauchees = paires.map(p => ({
      debut: p?.in?.check_time ? new Date(p.in.check_time).getTime() : NaN,
      fin: p?.out?.check_time ? new Date(p.out.check_time).getTime() : NaN,
    })).filter(p => Number.isFinite(p.debut) && Number.isFinite(p.fin) && debut < p.fin && fin > p.debut)
    if (!chevauchees.length) continue
    const deduction = minutesPausesDeductibles([pause], badges, { toleranceMinutes })
    // Une tolérance sortie/entrée peut masquer une pause qui chevauche une
    // paire, et l'arrondi à la minute peut ramener une pause courte à zéro.
    // Ne présenter aucun total plutôt que de compter ce temps comme travaillé.
    if (!deduction.minutes) throw new Error('Pauses versionnées ambiguës')
    if (chevauchees.length !== 1 || debut < chevauchees[0].debut || fin > chevauchees[0].fin ||
        intervalles.some(p => debut < p.fin && fin > p.debut)) throw new Error('Pauses versionnées ambiguës')
    intervalles.push({ debut, fin })
    retenues.push(pause)
  }
  return retenues
}

// Présentation versionnée : utiliser les mêmes paires que le calcul, et non
// `pause.jour` (qui peut différer de la journée d'entrée après minuit).
// La sélection ne détermine ni la visibilité finale ni la déduction : ces
// règles restent confiées aux services historiques selon le statut de pause.
export function pausesAfficheesDesPairesVersionnees(pauses, paires) {
  if (!Array.isArray(pauses) || !Array.isArray(paires)) throw new Error('Pauses indisponibles')
  return pauses.filter(pause => {
    const debut = Date.parse(pause?.debutISO || pause?.debut)
    const fin = Date.parse(pause?.finISO || pause?.fin)
    if (!Number.isFinite(debut) || !Number.isFinite(fin) || fin <= debut) return false
    return paires.some(paire => {
      const entree = Date.parse(paire?.in?.check_time), sortie = Date.parse(paire?.out?.check_time)
      return Number.isFinite(entree) && Number.isFinite(sortie) && debut >= entree && fin <= sortie
    })
  })
}

export function calculerPointagesTransition({ raw, date, periode, fuseau, options }) {
  if (!Array.isArray(raw) || periode?.etat !== 'disponible' || !periode.jours || !periode.jours[date]) throw new Error('Pointages indisponibles')
  const jour = periode.jours[date]
  // À la coupure, les deux moteurs ne doivent pas attribuer les mêmes badges
  // indépendamment. Des dates de lecture mixtes sans badges traversant la
  // coupure restent permises ; des événements mixtes sont refusés.
  if (!['ancien', 'versionne'].includes(jour.systeme) || !isValidTimezone(fuseau)) throw new Error('Pointages indisponibles')
  for (const badge of raw) {
    if (!badge?.check_time || !Number.isFinite(new Date(badge.check_time).getTime())) throw new Error('Pointages indisponibles')
    const civil = getPartsLocaux(badge.check_time, fuseau).jourISO
    if (periode.jours[civil]?.systeme !== jour.systeme) throw new Error('Pointages indisponibles à la coupure')
  }
  const opts = optionsPointagesTransition({ actif: true, lecture: jour, periode, fuseau, options })
  if (jour.systeme === 'ancien') return resoudrePointagesJournee(raw, date, opts)
  // Aucune source absente ou limitée au jour civil ne prouve l'absence de
  // pauses sur l'ensemble de la session. Les appelants doivent raccorder la
  // lecture complète avant de présenter un total versionné.
  if (opts.pausesCompletes !== true || !Array.isArray(opts.pauses)) throw new Error('Pauses indisponibles')
  const optionsStables = { ...opts, referenceNow: opts.referenceNow ?? new Date().toISOString() }
  const sansPauses = resoudrePointagesJournee(raw, date, { ...optionsStables, pauses: [] })
  const pauses = pausesDesPairesVersionnees(optionsStables.pauses ?? [], sansPauses.validPairs, raw, optionsStables.tolerancePauseMinutes)
  return resoudrePointagesJournee(raw, date, { ...optionsStables, pauses })
}
