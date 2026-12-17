import { preparerSemaine, semaineVide } from '../components/planning/preparation/semaine'

const iso = /^\d{4}-\d{2}-\d{2}$/
const revisionOk = value => value === null || (typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value))
function dateMs(date) {
  if (typeof date !== 'string' || !iso.test(date)) throw new Error('Date invalide')
  const n = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== date) throw new Error('Date invalide')
  return n
}
const dateISO = n => new Date(n).toISOString().slice(0, 10)

export function datesPlanning(reference, periode) {
  const date = new Date(dateMs(reference))
  let debut, nombre
  if (periode === 'semaine') {
    debut = date.valueOf() - ((date.getUTCDay() + 6) % 7) * 86400000
    nombre = 7
  } else if (periode === 'mois') {
    debut = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
    nombre = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  } else throw new Error('Période invalide')
  return Array.from({ length: nombre }, (_, i) => dateISO(debut + i * 86400000))
}

// Une case est convertie par le même validateur que la modale semaine :
// une pause doit être entièrement comprise dans le service, même de nuit.
export function preparerCasePlanning(caseJour) {
  const n = dateMs(caseJour?.jour)
  if (!revisionOk(caseJour?.revision) || typeof caseJour?.repriseGeneral !== 'boolean') throw new Error('Case invalide')
  if (Object.hasOwn(caseJour, 'couleur') && caseJour.couleur !== null && (typeof caseJour.couleur !== 'string' || !/^#[0-9a-f]{6}$/i.test(caseJour.couleur))) throw new Error('Couleur invalide')
  const couleur = Object.hasOwn(caseJour, 'couleur') ? { couleur:caseJour.couleur } : {}
  if (caseJour.repriseGeneral) {
    if (caseJour.actif !== false || caseJour.debut != null || caseJour.fin != null || caseJour.pause !== false || caseJour.pauseDebut != null || caseJour.pauseFin != null) throw new Error('Retour général invalide')
    return { jour: caseJour.jour, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: true, revision: caseJour.revision, ...couleur }
  }
  if (typeof caseJour.actif !== 'boolean') throw new Error('Case invalide')
  const numero = new Date(n).getUTCDay() || 7
  const semaine = semaineVide()
  semaine[numero - 1] = { jour: numero, actif: caseJour.actif, debut: caseJour.debut,
    fin: caseJour.fin, pause: caseJour.pause, pauseDebut: caseJour.pauseDebut, pauseFin: caseJour.pauseFin }
  const resultat = preparerSemaine(semaine)
  if (resultat.erreurs.length) throw new Error(resultat.erreurs.join(' '))
  const { jour: _numero, ...valeurs } = resultat.jours[numero - 1]
  return { jour: caseJour.jour, ...valeurs, repriseGeneral: false, revision: caseJour.revision, ...couleur }
}

export async function lireDonneesCasesPlanning(client, { enterpriseId, employeeIds = [], debut, fin }) {
  if (!client || typeof client.rpc !== 'function' || !enterpriseId || !Array.isArray(employeeIds) ||
      employeeIds.length > 500 || employeeIds.some(id => typeof id !== 'string' || !id.trim()) ||
      new Set(employeeIds).size !== employeeIds.length || dateMs(fin) < dateMs(debut) ||
      dateMs(fin) - dateMs(debut) > 62 * 86400000) throw new Error('Planning indisponible')
  let resultat
  try { resultat = await client.rpc('encheck_planning_cases_lire', { p_enterprise: enterpriseId, p_employees: employeeIds, p_debut: debut, p_fin: fin }) }
  catch { throw new Error('Planning indisponible') }
  if (resultat?.error || resultat?.data?.enterprise_id !== enterpriseId || !Array.isArray(resultat?.data?.lignes)) throw new Error('Planning indisponible')
  const dateMinimale = resultat.data.date_minimale
  try { dateMs(dateMinimale) } catch { throw new Error('Planning indisponible') }
  const lignes = [], deja = new Set()
  for (const ligne of resultat.data.lignes) {
    if ((ligne?.employee_id !== null && !employeeIds.includes(ligne?.employee_id)) || (ligne?.employee_id === null && ligne?.repriseGeneral)) throw new Error('Planning indisponible')
    if (ligne.jour < debut || ligne.jour > fin) throw new Error('Planning indisponible')
    const preparee = preparerCasePlanning(ligne)
    if (!preparee.revision) throw new Error('Planning indisponible')
    const cle = `${ligne.employee_id || 'general'}:${ligne.jour}`
    if (deja.has(cle)) throw new Error('Planning indisponible')
    deja.add(cle)
    lignes.push({ ...preparee, employee_id: ligne.employee_id })
  }
  return { lignes, dateMinimale }
}

export async function lireCasesPlanning(client, options) {
  return (await lireDonneesCasesPlanning(client, options)).lignes
}

export async function enregistrerCasesPlanning(client, { enterpriseId, employeeId = null, jours, motif = null }) {
  if (!client || typeof client.rpc !== 'function' || !enterpriseId || (employeeId !== null && !employeeId) ||
      !Array.isArray(jours) || jours.length < 1 || jours.length > 31) throw new Error('Planning indisponible')
  if (motif !== null && (typeof motif !== 'string' || motif.trim().length > 500)) throw new Error('Motif invalide')
  const preparees = jours.map(preparerCasePlanning)
  if (employeeId === null && preparees.some(j => j.repriseGeneral)) throw new Error('Retour général réservé aux employés')
  if (new Set(preparees.map(j => j.jour)).size !== preparees.length) throw new Error('Jour répété')
  let resultat
  try { resultat = await client.rpc('encheck_planning_cases_ecrire', { p_enterprise: enterpriseId, p_employee: employeeId, p_jours: preparees, p_motif: motif?.trim() || null }) }
  catch { throw new Error('Enregistrement impossible') }
  if (resultat?.error || resultat?.data !== preparees.length) throw new Error('Enregistrement impossible')
  return resultat.data
}
