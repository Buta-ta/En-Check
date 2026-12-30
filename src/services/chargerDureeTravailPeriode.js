import { agregerDureeTravailPeriodes } from './dureeTravailPeriodes'
import { DOMAINE_TEMPS, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import { lignesMulti } from './socleJuridique'
import { evaluerLiensSourcesRegle } from '../lib/liensSourcesRegle'
import { analyserReposHebdomadaire } from './reposHebdomadaire'
import { journeesReposDepuisPointages, evaluerReposQuotidien } from './reposQuotidien'
import { chargerSeuilsPointage } from './seuilsPointage'
import { analyserProtectionMineurs, reglesProtectionMineurs } from './protectionMineurs'
import { analyserTravailNuit } from './travailNuit'

const TAILLE_PAGE = 1000
const CACHE_MS = 30_000
const cachePeriodes = new Map()

export function provenanceSocleRegle(lignes, pays, domaine, cle) {
  const ligne = (lignes || []).find((item) => item.domaine === domaine && item.cle === cle)
  const decision = ligne
    ? evaluerLiensSourcesRegle(ligne.sources, { countryCode: pays })
    : { ok: false, code: 'regle_absente' }
  return {
    ruleKey: cle,
    label: ligne?.libelle || cle,
    article: ligne?.article || null,
    status: decision.ok ? 'applicable' : decision.code,
    applicabilite: ligne?.sources?.find((l) => l.role === 'fondement')?.applicability || 'unknown',
    links: ligne?.sources || [],
  }
}

export function valeurSocleRegleApplicable(lignes, pays, domaine, cle) {
  const ligne = (lignes || []).find((item) => item.domaine === domaine && item.cle === cle)
  if (!ligne || provenanceSocleRegle(lignes, pays, domaine, cle).status !== 'applicable'
    || ligne.valeur == null || !Number.isFinite(Number(ligne.valeur))) return null
  return Number(ligne.valeur)
}

function dateISOValide(valeur) {
  const date = String(valeur || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const instant = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(instant.getTime()) && instant.toISOString().slice(0, 10) === date
    ? date
    : null
}

export function calculerContingentAnnuelApplicable({ employe, codePays, date, reglesSocle }) {
  const datePeriode = dateISOValide(date)
  const annee = Number(datePeriode?.slice(0, 4))
  if (!Number.isInteger(annee) || annee < 2000 || annee > 9999) return null

  const contingentDuPays = valeurSocleRegleApplicable(
    reglesSocle, codePays, DOMAINE_HS, 'contingent_annuel',
  )
  if (contingentDuPays === null) return null

  const embauche = dateISOValide(employe?.hire_date)
  const typeContrat = String(employe?.contract_type || '').trim().toLowerCase()
  if (!embauche || !typeContrat) return null

  let contingentApplicable = contingentDuPays
  if (contingentDuPays > 0 && typeContrat.includes('cdd') && embauche.slice(0, 4) === String(annee)) {
    const moisEmbauche = Number(embauche.slice(5, 7))
    const moisFin = Number(datePeriode.slice(5, 7))
    const moisPresence = Math.max(0, Math.min(12, moisFin - moisEmbauche + 1))
    contingentApplicable = Math.round((contingentDuPays * moisPresence) / 12)
  }
  return contingentApplicable
}

async function lireToutesLesPages(construireRequete) {
  const lignes = []
  let attendu = null
  for (let debut = 0; ; debut += TAILLE_PAGE) {
    const { data, error, count } = await construireRequete(debut, debut + TAILLE_PAGE - 1)
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('Lecture de période incomplète')
    if (debut === 0 && count == null) throw new Error('La lecture de période ne garantit pas un total exhaustif')
    if (attendu == null) attendu = count
    lignes.push(...data)
    if (data.length < TAILLE_PAGE) break
  }
  if (attendu != null && lignes.length !== attendu) throw new Error('Lecture de période tronquée')
  return lignes
}

/**
 * Charge l'année civile locale complète jusqu'à la date demandée. La marge UTC
 * couvre les fuseaux extrêmes; l'agrégateur réattribue les badges au fuseau
 * de chaque entreprise. Toute erreur rend la période indisponible, jamais zéro.
 */
async function lireRegleReposEffective(supabase, employe, date) {
  if (typeof supabase?.rpc !== 'function') return { resolution: null, erreur: 'Lecture de la règle indisponible.' }
  try {
    const { data, error } = await supabase.rpc('encheck_regle_resolue', {
      p_entreprise: employe.enterprise_id,
      p_employe: employe.id,
      p_cle: 'repos_minimum_heures',
      p_date: date,
    })
    if (error) throw error
    const resolution = Array.isArray(data) ? data[0] : data
    return { resolution: resolution || { valeur: null, origine: 'aucune' }, erreur: null }
  } catch (error) {
    return { resolution: null, erreur: error?.message || 'Lecture de la règle indisponible.' }
  }
}

export function evaluerReposDuJour({ pointages, employe, date, resolution, erreur, seuilEntreprise }) {
  if (erreur || !resolution) {
    return { disponible: false, alerte: false, motif: 'règle de repos indisponible', erreur: erreur || null }
  }
  // La règle versionnée personnelle/entreprise prévaut; à défaut, respecter le
  // réglage général de pointage (clé repos_quotidien_heures), s'il est défini.
  const valeurResolution = resolution.valeur == null || resolution.valeur === '' ? null : Number(resolution.valeur)
  const minimum = Number.isFinite(valeurResolution) && valeurResolution > 0
    ? valeurResolution
    : (Number.isFinite(Number(seuilEntreprise)) && Number(seuilEntreprise) > 0 ? Number(seuilEntreprise) : null)
  const origine = valeurResolution != null && Number.isFinite(valeurResolution) && valeurResolution > 0
    ? resolution.origine || 'entreprise'
    : minimum == null ? 'aucune' : 'reglage_pointage'
  const journees = journeesReposDepuisPointages(pointages, employe.enterprises?.timezone || 'UTC', date)
  const evaluation = evaluerReposQuotidien({ journees, minimumHeures: minimum })
  const ecart = evaluation.ecarts.find((item) => item.vers === date) || null
  return {
    disponible: evaluation.disponible,
    alerte: Boolean(ecart && !ecart.respecte),
    motif: evaluation.motif,
    minimum: evaluation.minimum,
    origine,
    dateEffet: resolution.dateEffet || resolution.date_effet || null,
    verrouille: resolution.verrouille === true,
    ecart,
  }
}

async function chargerEtAgregerDureeTravail({ supabase, employes = [], date, entrepriseId = null }) {
  const annee = Number(String(date || '').slice(0, 4))
  if (!Number.isInteger(annee) || annee < 2000 || annee > 9999) throw new Error('Date de période invalide')
  const debut = `${annee}-01-01`
  const utcDebut = new Date(Date.UTC(annee - 1, 11, 31)).toISOString()
  const utcFin = new Date(Date.UTC(annee + 1, 0, 2)).toISOString()
  const filtreEntreprise = entrepriseId && entrepriseId !== 'all' ? entrepriseId : null

  const pointages = await lireToutesLesPages((from, to) => {
    let q = supabase.from('attendances')
      .select('id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, estimation_validee_le, estimation_remplacee_le', { count: 'exact' })
      .gte('check_time', utcDebut).lt('check_time', utcFin)
      .order('check_time', { ascending: true }).order('id', { ascending: true }).range(from, to)
    if (filtreEntreprise) q = q.eq('enterprise_id', filtreEntreprise)
    return q
  })

  const pauses = await lireToutesLesPages((from, to) => {
    let q = supabase.from('encheck_pauses')
      .select('id, employee_id, enterprise_id, jour, debut, fin, duree_minutes, statut, source', { count: 'exact' })
      .gte('jour', debut).lte('jour', date).order('jour').order('id').range(from, to)
    if (filtreEntreprise) q = q.eq('enterprise_id', filtreEntreprise)
    return q
  })

  const pausesMinutes = {}
  const badgesParEmploye = new Map()
  for (const badge of pointages) {
    if (!badgesParEmploye.has(badge.employee_id)) badgesParEmploye.set(badge.employee_id, [])
    badgesParEmploye.get(badge.employee_id).push(badge)
  }
  for (const pause of pauses) {
    if (!pause?.employee_id || !pause?.jour) continue
    const presume = pause.statut === 'presumee' || pause.source === 'presumee'
    if (pause.statut === 'ecartee' || (presume && pause.statut !== 'validee')) continue
    const minutes = Number(pause.duree_minutes)
    if (!Number.isFinite(minutes) || minutes <= 0) continue
    const pauseDebut = new Date(pause.debut).getTime()
    const pauseFin = pause.fin ? new Date(pause.fin).getTime() : NaN
    const badgesEmp = badgesParEmploye.get(pause.employee_id) || []
    const dejaHorsTravail = Number.isFinite(pauseDebut) && Number.isFinite(pauseFin)
      && badgesEmp.some((badge) => {
        const type = String(badge.check_type || '').toLowerCase()
        return ['out', 'o', 'sortie'].includes(type)
          && new Date(badge.check_time).getTime() <= pauseDebut
          && badgesEmp.some((reprise) => ['in', 'i', 'entree', 'entrée'].includes(String(reprise.check_type || '').toLowerCase())
            && new Date(reprise.check_time).getTime() >= pauseFin
            && new Date(reprise.check_time).getTime() > new Date(badge.check_time).getTime())
      })
    // Si une sortie/rentrée badge déjà encadre la pause, l'intervalle n'est
    // pas dans les paires travaillées : ne pas la déduire une seconde fois.
    if (dejaHorsTravail) continue
    pausesMinutes[pause.employee_id] ||= {}
    pausesMinutes[pause.employee_id][String(pause.jour).slice(0, 10)] =
      (pausesMinutes[pause.employee_id][String(pause.jour).slice(0, 10)] || 0) + minutes
  }

  const parEmploye = {}
  const pointagesParEmploye = new Map()
  for (const badge of pointages) {
    if (!pointagesParEmploye.has(badge.employee_id)) pointagesParEmploye.set(badge.employee_id, [])
    pointagesParEmploye.get(badge.employee_id).push(badge)
  }
  const reglesReposParEmploye = new Map(await Promise.all(employes.map(async (employe) => {
    const [regle, seuils] = await Promise.all([
      lireRegleReposEffective(supabase, employe, date),
      chargerSeuilsPointage(employe.enterprise_id),
    ])
    return [employe.id, { ...regle, seuilEntreprise: seuils?.reposQuotidienHeures }]
  })))
  const paysRegles = [...new Set(employes.map((e) => e.enterprises?.country_code).filter(Boolean))]
  const reglesSocleParPays = new Map(await Promise.all(paysRegles.map(async (pays) => {
    try {
      return [pays, await lignesMulti({ pays, date })]
    } catch {
      // Source/RPC indisponible : aucune règle n’est promue depuis la fiche.
      return [pays, []]
    }
  })))

  for (const employe of employes) {
    const timezone = employe.enterprises?.timezone || 'UTC'
    const codePays = employe.enterprises?.country_code || null
    const reglesJeunes = reglesProtectionMineurs(codePays)
    // Attribution par règle, depuis la projection multi-sources du socle.
    const reglesSocle = reglesSocleParPays.get(codePays) || []
    const valeurSiFondementEtabli = (domaine, cle) =>
      valeurSocleRegleApplicable(reglesSocle, codePays, domaine, cle)
    const seuilHebdomadaire = valeurSiFondementEtabli(DOMAINE_TEMPS, 'duree_hebdomadaire')
    const plafondJournalier = valeurSiFondementEtabli(DOMAINE_TEMPS, 'plafond_journalier')
    const plafondHebdomadaire = valeurSiFondementEtabli(DOMAINE_TEMPS, 'plafond_hebdomadaire')
    const reposMinimumHeures = valeurSiFondementEtabli(DOMAINE_TEMPS, 'repos_hebdomadaire')
    const contingentApplicable = calculerContingentAnnuelApplicable({ employe, codePays, date, reglesSocle })
    const badges = pointagesParEmploye.get(employe.id) || []
    const pausesEmploye = { [employe.id]: pausesMinutes[employe.id] || {} }
    const periodeAgregee = agregerDureeTravailPeriodes({
      pointages: badges,
      pausesMinutes: pausesEmploye,
      fuseau: timezone,
      debut,
      fin: date,
      complet: true,
      seuilHebdomadaireHeures: seuilHebdomadaire,
      plafondJournalierHeures: plafondJournalier,
      plafondHebdomadaireHeures: plafondHebdomadaire,
      contingentAnnuelHeures: contingentApplicable,
    })[employe.id] || {
      complet: true, debut, fin: date, secondesAnnee: 0, heuresAnnee: 0,
      semaines: [], pointagesIncomplets: 0,
      heuresSupplementairesAnneeEstimees: seuilHebdomadaire === null ? null : 0,
      seuilHebdomadaireHeures: seuilHebdomadaire,
      plafondJournalierHeures: plafondJournalier,
      plafondHebdomadaireHeures: plafondHebdomadaire,
      contingentAnnuelHeures: contingentApplicable,
    }
    const clesSeuils = [
      ['duree_hebdomadaire', DOMAINE_TEMPS], ['plafond_journalier', DOMAINE_TEMPS],
      ['plafond_hebdomadaire', DOMAINE_TEMPS], ['repos_hebdomadaire', DOMAINE_TEMPS],
      ['contingent_annuel', DOMAINE_HS],
    ]
    parEmploye[employe.id] = {
      ...periodeAgregee,
      provenancesRegles: clesSeuils.map(([cle, domaine]) => provenanceSocleRegle(reglesSocle, codePays, domaine, cle)),
      reposHebdomadaire: reposMinimumHeures ? analyserReposHebdomadaire({
        pointages: badges, fuseau: timezone, debut, fin: date, embauche: employe.hire_date,
        reposMinimumHeures,
      }) : [],
      reposQuotidien: evaluerReposDuJour({
        pointages: badges,
        employe,
        date,
        ...(reglesReposParEmploye.get(employe.id) || {}),
      }),
      protectionMineurs: reglesJeunes ? analyserProtectionMineurs({
        pointages: badges, dateNaissance: employe.date_of_birth, fuseau: timezone, jusqua: date,
        ...reglesJeunes,
      }) : null,
      travailNuit: analyserTravailNuit({
        pointages: badges, fuseau: timezone, codePays, dateNaissance: employe.date_of_birth, jusqua: date,
        seuilHebdomadaireHeures: seuilHebdomadaire,
      }),
    }
  }
  return parEmploye
}

export function chargerDureeTravailPeriode(options = {}) {
  const key = `${options.entrepriseId || 'all'}:${options.date || ''}`
  const maintenant = Date.now()
  const entree = cachePeriodes.get(key)
  if (entree && entree.expire > maintenant) return entree.promise
  const promise = chargerEtAgregerDureeTravail(options).catch((error) => {
    cachePeriodes.delete(key)
    throw error
  })
  cachePeriodes.set(key, { expire: maintenant + CACHE_MS, promise })
  while (cachePeriodes.size > 8) cachePeriodes.delete(cachePeriodes.keys().next().value)
  return promise
}
