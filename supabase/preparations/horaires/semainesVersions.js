// Adaptateur préparatoire : aucune RPC de ce fichier n'est ouverte ni déployée.
// L'état inconnu reste explicite : aucune lecture de l'état courant en secours.
import { semaineVide, validerSemaine } from '../../../src/components/planning/preparation/semaine.js'
const DATE = /^\d{4}-\d{2}-\d{2}$/
function lireDate(s) {
  if (!DATE.test(s || '')) throw new Error('Période indisponible')
  const n = Date.parse(`${s}T00:00:00Z`)
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== s) throw new Error('Période indisponible')
  return n
}
function datesEntre(debut, fin) {
  const a = lireDate(debut), b = lireDate(fin)
  if (b < a || b - a > 365 * 86400000) throw new Error('Période indisponible')
  return Array.from({ length: (b - a) / 86400000 + 1 }, (_, i) => new Date(a + i * 86400000).toISOString().slice(0, 10))
}
function jourISO(date) { return new Date(`${date}T00:00:00Z`).getUTCDay() || 7 }
// Identifiants transmis en texte : un bigint PostgreSQL peut dépasser la
// précision d'un nombre JavaScript. L'absence reste acceptée pour les anciens
// prototypes, mais n'est jamais interprétée comme une version vérifiée.
function lireRevision(objet) {
  if (!Object.hasOwn(objet, 'revision')) return {}
  const revision = objet.revision
  const typeAttendu = objet.source === 'exception' ? 'exception' : objet.source === 'modele' ? 'modele' : 'semaine'
  if (!revision || revision.type !== typeAttendu || typeof revision.id !== 'string' || !/^[1-9]\d*$/.test(revision.id)) throw new Error('Version indisponible')
  return { revision: { type: revision.type, id: revision.id } }
}
function lireJour(date, horaire) {
  if (!horaire || !['inconnu', 'repos', 'connu'].includes(horaire.etat)) throw new Error('Horaire indisponible')
  if (horaire.etat === 'inconnu') return { etat: 'inconnu' }
  if (!['general', 'modele', 'personnel', 'exception'].includes(horaire.source)) throw new Error('Horaire indisponible')
  const ligne = horaire.horaire
  if (!ligne || ligne.jour !== jourISO(date) || ligne.actif !== (horaire.etat === 'connu')) throw new Error('Horaire indisponible')
  const sem = semaineVide(); sem[ligne.jour - 1] = ligne
  if (validerSemaine(sem).length) throw new Error('Horaire incomplet')
  if (horaire.etat === 'repos') {
    if (ligne.debut != null || ligne.fin != null || ligne.pause !== false || ligne.pauseDebut != null || ligne.pauseFin != null) throw new Error('Horaire incomplet')
    return { etat: 'repos', source: horaire.source, ...lireRevision(horaire) }
  }
  if (!ligne.pause && (ligne.pauseDebut != null || ligne.pauseFin != null)) throw new Error('Horaire incomplet')
  return { etat: 'connu', source: horaire.source, ...lireRevision(horaire), plan: {
    start_time: ligne.debut, end_time: ligne.fin, work_days: [ligne.jour],
    has_break: ligne.pause, break_start: ligne.pause ? ligne.pauseDebut : null,
    break_end: ligne.pause ? ligne.pauseFin : null,
    sourcePlanning: horaire.source === 'general' ? 'defaut' : horaire.source === 'modele' ? 'affecte' : 'personnalise',
  } }
}
// Ces valeurs restent brutes : leur interprétation par les calculs (dont les
// exceptions et les changements de journée) doit encore être validée.
function lireParametres(p) {
  if (p?.etat === 'inconnu') return { etat: 'inconnu' }
  const heure = /^(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?|24:00:00)$/
  if (p?.etat !== 'connu' || !['general', 'modele', 'personnel'].includes(p.source) ||
      !(p.bascule === null || (typeof p.bascule === 'string' && heure.test(p.bascule))) ||
      !(p.tolerance_minutes === null || (Number.isSafeInteger(p.tolerance_minutes) && p.tolerance_minutes >= -2147483648 && p.tolerance_minutes <= 2147483647))) throw new Error('Paramètres indisponibles')
  return { etat: 'connu', source: p.source, bascule: p.bascule, tolerance_minutes: p.tolerance_minutes, ...lireRevision(p) }
}
function lireReponse(data, jours, jetonRequis) {
  if (jetonRequis && data?.ok !== true) throw new Error('Session indisponible')
  if (data?.etat === 'desactive') return { etat: 'desactive', jours: {} }
  if (data?.etat !== 'disponible' || !Array.isArray(data.jours) || data.jours.length !== jours.length) throw new Error('Planning incomplet')
  const resultat = {}, parametresParJour = {}
  for (let i = 0; i < jours.length; i++) {
    if (data.jours[i]?.jour !== jours[i]) throw new Error('Planning incomplet')
    resultat[jours[i]] = lireJour(jours[i], data.jours[i].horaire)
    parametresParJour[jours[i]] = lireParametres(data.jours[i].parametres)
  }
  return { etat: 'disponible', jours: resultat, parametresParJour }
}
async function requete(client, rpc, args, jours, jetonRequis) {
  let reponse
  // Un fournisseur peut inclure le jeton ou des données personnelles dans son
  // erreur. Ne jamais les propager vers les messages ni les journaux.
  try { reponse = await client.rpc(rpc, args) } catch { throw new Error('Planning indisponible') }
  if (!reponse || reponse.error) throw new Error('Planning indisponible')
  return lireReponse(reponse.data, jours, jetonRequis)
}
// Lecture mixte préparatoire pour la transition. La coupure est choisie par
// le serveur, jamais par le navigateur. Un jour « ancien » reste un marqueur :
// les lecteurs hérités seuls sont responsables de son interprétation.
function lireTransition(data, jours, jetonRequis) {
  if (jetonRequis && data?.ok !== true) throw new Error('Session indisponible')
  if (data?.etat === 'desactive') return { etat: 'desactive', jours: {} }
  if (data?.etat !== 'disponible' || !Array.isArray(data.jours) || data.jours.length !== jours.length) throw new Error('Planning incomplet')
  const resultat = {}; let versionneVu = false
  for (let i = 0; i < jours.length; i++) {
    const item = data.jours[i], lecture = item?.lecture
    if (item?.jour !== jours[i] || !lecture || !['ancien', 'versionne'].includes(lecture.systeme)) throw new Error('Planning incomplet')
    if (lecture.systeme === 'ancien') {
      if (versionneVu || Object.hasOwn(lecture, 'horaire') || Object.hasOwn(lecture, 'parametres')) throw new Error('Planning incomplet')
      resultat[jours[i]] = { systeme: 'ancien' }
    } else {
      versionneVu = true
      resultat[jours[i]] = { systeme: 'versionne', horaire: lireJour(jours[i], lecture.horaire), parametres: lireParametres(lecture.parametres) }
    }
  }
  return { etat: 'disponible', jours: resultat }
}
async function requeteTransition(client, rpc, args, jours, jetonRequis) {
  let reponse
  try { reponse = await client.rpc(rpc, args) } catch { throw new Error('Planning indisponible') }
  if (!reponse || reponse.error) throw new Error('Planning indisponible')
  return lireTransition(reponse.data, jours, jetonRequis)
}
export async function chargerTransitionsGrille(client, { enterpriseId, employeeIds, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (!enterpriseId || !Array.isArray(employeeIds) || employeeIds.length < 1 || employeeIds.length > 100 ||
      employeeIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(employeeIds).size !== employeeIds.length || jours.length > 62) throw new Error('Planning indisponible')
  let reponse
  try { reponse = await client.rpc('encheck_semaine_transition_grille_admin', { p_enterprise: enterpriseId, p_employees: employeeIds, p_debut: debut, p_fin: fin }) } catch { throw new Error('Planning indisponible') }
  if (!reponse || reponse.error || !Array.isArray(reponse.data?.personnes) || reponse.data.personnes.length !== employeeIds.length) throw new Error('Planning indisponible')
  const personnes = Object.create(null)
  for (let i = 0; i < employeeIds.length; i++) {
    const item = reponse.data.personnes[i]
    if (item?.employee_id !== employeeIds[i]) throw new Error('Planning incomplet')
    personnes[employeeIds[i]] = lireTransition(item.lecture, jours, false)
  }
  return personnes
}

export function chargerTransitionAdmin(client, { enterpriseId, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (!enterpriseId || !employeeId) throw new Error('Planning indisponible')
  return requeteTransition(client, 'encheck_semaine_transition_periode_admin', { p_enterprise: enterpriseId, p_employee: employeeId, p_debut: debut, p_fin: fin }, jours, false)
}
export function chargerTransitionSalarie(client, { jeton, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024) throw new Error('Session indisponible')
  return requeteTransition(client, 'encheck_semaine_transition_periode_salarie', { p_jeton: jeton, p_debut: debut, p_fin: fin }, jours, true)
}
export function chargerTransitionBorne(client, { jeton, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024 || !employeeId) throw new Error('Session indisponible')
  return requeteTransition(client, 'encheck_semaine_transition_periode_borne', { p_jeton: jeton, p_employee: employeeId, p_debut: debut, p_fin: fin }, jours, true)
}

export function chargerSemaineAdmin(client, { enterpriseId, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (!enterpriseId || !employeeId) throw new Error('Planning indisponible')
  return requete(client, 'encheck_semaine_prototype_periode_admin', { p_enterprise: enterpriseId, p_employee: employeeId, p_debut: debut, p_fin: fin }, jours, false)
}
export function chargerSemaineSalarie(client, { jeton, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024) throw new Error('Session indisponible')
  return requete(client, 'encheck_semaine_prototype_periode_salarie', { p_jeton: jeton, p_debut: debut, p_fin: fin }, jours, true)
}
export function chargerSemaineBorne(client, { jeton, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024 || !employeeId) throw new Error('Session indisponible')
  return requete(client, 'encheck_semaine_prototype_periode_borne', { p_jeton: jeton, p_employee: employeeId, p_debut: debut, p_fin: fin }, jours, true)
}
