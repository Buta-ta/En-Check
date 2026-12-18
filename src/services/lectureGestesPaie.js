// Adaptateur paie du contrat applicatif publié par A (b3f0e022).
// Aucun accès aux grilles historiques : un trou ne déclenche pas de repli.
import { datePaieMs, decalerJourPaie, joursPaie } from './casesPaie'
import { preparerCasePlanning } from './planningCases'
import { isValidTimezone } from '../utils/timezoneUtils'

export const CONTRAT_GESTES_PAIE = 'gestes-v1'
const TYPES = new Set(['horaire', 'repos', 'vide', 'pause_autonome', 'conge', 'reprise_general'])
const erreur = () => new Error('Lecture Planning incompatible ou incomplète : calcul de paie bloqué')
const objet = x => x && typeof x === 'object' && !Array.isArray(x)
const cles = (x, permises) => objet(x) && Object.keys(x).every(k => permises.includes(k))

function validerLigne(l, ids, debut, fin) {
  if (!cles(l, ['employeeId', 'jour', 'revision', 'valeur']) || (l.employeeId !== null && !ids.includes(l.employeeId)) ||
      typeof l.revision !== 'string' || !/^[1-9]\d{0,17}$/.test(l.revision) || l.jour < debut || l.jour > fin) throw erreur()
  datePaieMs(l.jour)
  const v = l.valeur
  if (!cles(v, ['type', 'debut', 'fin', 'pause', 'pauseDebut', 'pauseFin', 'couleur', 'nom']) || !TYPES.has(v.type) ||
      (l.employeeId === null && v.type === 'reprise_general') ||
      ('couleur' in v && v.couleur !== null && (typeof v.couleur !== 'string' || !/^#[0-9a-f]{6}$/i.test(v.couleur))) ||
      ('nom' in v && (typeof v.nom !== 'string' || !v.nom.length || v.nom.length > 120))) throw erreur()
  if (!['horaire', 'pause_autonome'].includes(v.type)) {
    if (['debut', 'fin', 'pause', 'pauseDebut', 'pauseFin'].some(k => k in v)) throw erreur()
  } else {
    if (v.type === 'pause_autonome' && ['pause', 'pauseDebut', 'pauseFin'].some(k => k in v)) throw erreur()
    if (v.type === 'horaire' && v.pause === false && ('pauseDebut' in v || 'pauseFin' in v)) throw erreur()
    preparerCasePlanning({ jour: l.jour, revision: l.revision, repriseGeneral: false, actif: true,
      debut: v.debut, fin: v.fin, pause: v.type === 'horaire' ? v.pause : false,
      pauseDebut: v.pauseDebut ?? null, pauseFin: v.pauseFin ?? null })
  }
}

export async function chargerGestesPaie(client, { enterpriseId, employeeIds, debut, fin, fuseau }) {
  joursPaie(debut, fin)
  if (!client?.rpc || !enterpriseId || !Array.isArray(employeeIds) || new Set(employeeIds).size !== employeeIds.length ||
      employeeIds.some(id => typeof id !== 'string' || !id.trim()) || !isValidTimezone(fuseau)) throw erreur()
  const ids = [...employeeIds].sort(), a = decalerJourPaie(debut, -2), b = decalerJourPaie(fin, 1)
  const lecture = { contrat: CONTRAT_GESTES_PAIE, enterpriseId, employeeIds: ids, debut: a, fin: b, fuseau,
    generales: Object.create(null), personnelles: Object.fromEntries(ids.map(id => [id, Object.create(null)])) }
  const dates = joursPaie(a, b)
  for (let d = 0; d < dates.length; d += 63) {
    let generalTemoin = null
    // Lire aussi le général quand la liste des salariés est vide.
    for (let i = 0; i < Math.max(ids.length, 1); i += 500) {
      const lot = ids.slice(i, i + 500), du = dates[d], au = dates[Math.min(d + 62, dates.length - 1)]
      const { data, error } = await client.rpc('encheck_planning_gestes_lire', {
        p_enterprise: enterpriseId, p_employees: lot, p_debut: du, p_fin: au,
      })
      if (error || !cles(data, ['contrat', 'enterpriseId', 'employeeIds', 'debut', 'fin', 'complet', 'lignes']) ||
          data.contrat !== CONTRAT_GESTES_PAIE || data.complet !== true || data.enterpriseId !== enterpriseId ||
          !Array.isArray(data.employeeIds) || data.employeeIds.length !== lot.length ||
          data.employeeIds.some((id, n) => id !== lot[n]) || data.debut !== du || data.fin !== au || !Array.isArray(data.lignes)) throw erreur()
      const deja = new Set(), generales = []
      for (const l of data.lignes) {
        validerLigne(l, lot, du, au)
        const cle = JSON.stringify([l.employeeId, l.jour])
        if (deja.has(cle)) throw erreur()
        deja.add(cle)
        if (l.employeeId === null) generales.push(l)
        const cible = l.employeeId === null ? lecture.generales : lecture.personnelles[l.employeeId]
        cible[l.jour] = structuredClone(l)
      }
      const signature = JSON.stringify(generales.sort((x, y) => x.jour.localeCompare(y.jour)))
      if (generalTemoin !== null && generalTemoin !== signature) throw erreur()
      generalTemoin = signature
    }
  }
  return lecture
}

export function plansGestesPaie(lecture, employeeId, debut, fin) {
  if (lecture.contrat !== CONTRAT_GESTES_PAIE || lecture.employeeId !== employeeId) throw erreur()
  const plans = Object.create(null)
  for (const jour of joursPaie(lecture.debut, lecture.fin)) {
    const p = lecture.personnelles[jour], g = lecture.generales[jour]
    const reprise = p?.valeur.type === 'reprise_general'
    const l = reprise ? g : p || g
    // La période demandée exige des décisions explicites, repos compris.
    // Les marges nocturnes sans travail pourront rester sans créneau.
    if (!l) {
      if (reprise || (jour >= debut && jour <= fin)) throw erreur()
      continue
    }
    validerLigne(l, [employeeId], lecture.debut, lecture.fin)
    const v = l.valeur, source = l.employeeId === null ? 'generale' : 'personnelle'
    if (v.type === 'conge' || v.type === 'pause_autonome') throw new Error(`Type Planning ${v.type} non calculable en paie : vérification requise`)
    if (v.type === 'vide') continue // Ne devient ni repos ni horaire général.
    if (!['horaire', 'repos'].includes(v.type)) throw erreur()
    plans[jour] = { start_time: v.type === 'horaire' ? v.debut : null, end_time: v.type === 'horaire' ? v.fin : null,
      has_break: v.type === 'horaire' && v.pause, break_start: v.pauseDebut ?? null, break_end: v.pauseFin ?? null,
      work_days: v.type === 'horaire' ? [new Date(datePaieMs(jour)).getUTCDay() || 7] : [],
      repos: v.type === 'repos', sourcePlanning: source, late_tolerance_minutes: 0,
      provenanceCase: { source, revision: l.revision, reprise, type: v.type, contrat: CONTRAT_GESTES_PAIE } }
  }
  return plans
}

// Un lot de sources sans état connu ne peut emprunter le parcours historique.
export function validerContratSourcePaie(source) {
  if (typeof source?.planningActif !== 'boolean') throw erreur()
  if (source.planningActif) {
    if (source.contratLecturePaie !== CONTRAT_GESTES_PAIE || source.planningPaie?.lecture?.contrat !== CONTRAT_GESTES_PAIE) throw erreur()
  } else if (source.contratLecturePaie !== null || source.planningPaie !== null) throw erreur()
}
