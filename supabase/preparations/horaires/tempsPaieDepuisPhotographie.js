// PONT LOCAL DE SIMULATION, NON RACCORDÉ À LA PAIE OU AUX ÉCRANS.
// Les données de photographie et d'horaires ne sont pas encore obtenues dans
// une même requête autorisée ; leur présence ne prouve pas leur complétude.
// Ne produit aucun montant ni bulletin et ne donne aucune autorisation.
import { calculerPointagesTransition, fenetrePointagesTransition } from '../../../src/components/planning/preparation/pointagesTransition.js'
import { construirePauses, estPausePresumee, minutesPausesDeductibles } from '../../../src/services/pausesService.js'
import { isValidTimezone } from '../../../src/utils/timezoneUtils.js'
import { jourEntreeTransition } from './jourTravailTransition.js'

export function simulerTempsPaieDepuisPhotographie({ photographie, enterpriseId, employeeId, debut, fin, fuseau, periode, seuils, referenceNow }) {
  if (typeof enterpriseId !== 'string' || !enterpriseId || typeof employeeId !== 'string' || !employeeId ||
      !isValidTimezone(fuseau) || !referenceNow || !Number.isFinite(Date.parse(referenceNow)) ||
      !seuils || !['appariementHeures', 'gardeMaxHeures', 'oubliSortieHeures', 'seuilRebondSecondes'].every(k =>
        typeof seuils[k] === 'number' && Number.isFinite(seuils[k]) && seuils[k] >= 0) ||
      seuils.appariementHeures <= 0 || seuils.appariementHeures > 168 || seuils.gardeMaxHeures <= 0 || seuils.oubliSortieHeures <= 0) throw new Error('Contexte de simulation indisponible')
  const fenetre = fenetrePointagesTransition(debut, fin)
  const debutMs = Date.parse(`${debut}T00:00:00Z`), finMs = Date.parse(`${fin}T00:00:00Z`)
  if (finMs - debutMs > 30 * 86400000 || photographie?.ok !== true || photographie.enterprise_id !== enterpriseId ||
      !Array.isArray(photographie.badges) || !Array.isArray(photographie.pauses) ||
      Date.parse(photographie.debut) > Date.parse(`${fenetre.debutBadges}T00:00:00Z`) ||
      Date.parse(photographie.fin_exclusive) < Date.parse(`${fenetre.finBadgesExclusive}T00:00:00Z`) ||
      !Number.isFinite(Date.parse(photographie.debut)) || !Number.isFinite(Date.parse(photographie.fin_exclusive))) throw new Error('Photographie incomplète')
  const ids = new Set(), badges = []
  for (const badge of photographie.badges) {
    if (!badge?.id || ids.has(badge.id) || badge.enterprise_id !== enterpriseId || badge.employee_id !== employeeId ||
        !badge.check_time || !Number.isFinite(Date.parse(badge.check_time))) throw new Error('Photographie incohérente')
    ids.add(badge.id); badges.push(badge)
  }
  const pauseIds = new Set()
  for (const p of photographie.pauses) {
    if (!p?.id || pauseIds.has(p.id) || p.enterprise_id !== enterpriseId || p.employee_id !== employeeId ||
        !p.debut || !Number.isFinite(Date.parse(p.debut)) || !p.fin || !Number.isFinite(Date.parse(p.fin)) || Date.parse(p.fin) <= Date.parse(p.debut) ||
        !['reelle', 'presumee', 'validee', 'ecartee'].includes(p.statut) || !['pointee', 'presumee', 'admin'].includes(p.source)) throw new Error('Photographie incohérente')
    pauseIds.add(p.id)
  }
  // Une simulation de paie ne transforme jamais une session incomplète ou
  // ambiguë en zéro. Cette garde volontairement stricte peut refuser des
  // rebonds qu'une future réconciliation saura éventuellement traiter.
  badges.sort((a, b) => Date.parse(a.check_time) - Date.parse(b.check_time))
  for (let i = 0; i < badges.length; i++) {
    const t = Date.parse(badges[i].check_time)
    if (badges[i].check_type !== (i % 2 === 0 ? 'in' : 'out') ||
        t < Date.parse(photographie.debut) || t >= Date.parse(photographie.fin_exclusive) ||
        (i > 0 && t <= Date.parse(badges[i - 1].check_time)) ||
        (i % 2 === 1 && (t - Date.parse(badges[i - 1].check_time) < seuils.seuilRebondSecondes * 1000 ||
          t - Date.parse(badges[i - 1].check_time) > seuils.appariementHeures * 3600000))) throw new Error('Session incomplète ou ambiguë')
  }
  if (badges.length % 2) throw new Error('Session incomplète ou ambiguë')
  const pairesAttendues = new Map()
  for (let i = 0; i < badges.length; i += 2) {
    const attribution = jourEntreeTransition({ instant: badges[i].check_time, fuseau, lecture: periode })
    if (attribution.etat !== 'connu') throw new Error('Journée de session indisponible')
    if (!pairesAttendues.has(attribution.jour)) pairesAttendues.set(attribution.jour, [])
    pairesAttendues.get(attribution.jour).push([badges[i].id, badges[i + 1].id])
  }
  const pauses = construirePauses(photographie.pauses).paies
  for (const pause of pauses) {
    if (pause.statut === 'ecartee' || (estPausePresumee(pause) && pause.statut !== 'validee')) continue
    const p1 = Date.parse(pause.debutISO), p2 = Date.parse(pause.finISO)
    // Le lecteur commun arrondit les durées à la minute : ne pas convertir
    // une pause courte mais réelle en zéro pour cette simulation stricte.
    if (p2 - p1 < 30000) throw new Error('Pause sans session certaine')
    const deductible = minutesPausesDeductibles([pause], badges).minutes > 0
    let inclusions = 0, chevauchements = 0
    for (let i = 0; i < badges.length; i += 2) {
      const entree = Date.parse(badges[i].check_time), sortie = Date.parse(badges[i + 1].check_time)
      if (p1 >= entree && p2 <= sortie) inclusions++
      if (p1 < sortie && p2 > entree) chevauchements++
    }
    // La tolérance du lecteur historique peut qualifier une pause comme déjà
    // matérialisée par sortie/entrée alors qu'elle chevauche encore du travail.
    // Ne pas faire disparaître ces minutes en silence dans la simulation.
    if ((!deductible && chevauchements > 0) || (deductible && inclusions !== 1)) throw new Error('Pause sans session certaine')
  }
  const jours = []
  for (let ms = debutMs; ms <= finMs; ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10)
    if (periode?.jours?.[date]?.systeme !== 'versionne') throw new Error('Période versionnée indisponible')
    const r = calculerPointagesTransition({ raw: badges, date, periode, fuseau, options: { seuils, pauses, pausesCompletes: true, referenceNow } })
    const constatees = r.validPairs.map(p => [p.in?.id, p.out?.id])
    if (JSON.stringify(constatees) !== JSON.stringify(pairesAttendues.get(date) || [])) throw new Error('Appariement non concordant')
    jours.push({ dateStr: date, totalWorkedSeconds: r.totalSecondes, totalBrutSecondes: r.totalSecondesBrut, pausesDeduitesSecondes: r.pauseDeduitesSecondes })
  }
  return { etat: 'calcule_experimental', usage: 'simulation_hors_paie', jours,
    avertissement: 'Photographie et horaires non réunis dans un snapshot autorisé ; complétude, taux et majorations non prouvés. Aucun montant payable.' }
}
