import { DOMAINE_NUIT, reglePays, preuveDuDomaine } from '../lib/conformiteTempsTravail'
import { PREUVE } from '../lib/socleJuridique'

const ENTREES = new Set(['in', 'i', 'entree', 'entrée'])
const SORTIES = new Set(['out', 'o', 'sortie'])

function dateISO(valeur) {
  const s = String(valeur || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

export function reglesProtectionMineurs(codePays) {
  const repos = reglePays(codePays, 'jeunes_travailleurs', 'repos_minimum')
  const nuit = reglePays(codePays, DOMAINE_NUIT, 'plage_nuit')
  const interdit = reglePays(codePays, 'jeunes_travailleurs', 'nuit_interdite')
  const heures = String(nuit?.valeur || '').match(/(\d{1,2})\s*h?\s*→\s*(\d{1,2})\s*h?/i)
  const preuveJeunes = preuveDuDomaine(codePays, 'jeunes_travailleurs')
  const preuveNuit = preuveDuDomaine(codePays, DOMAINE_NUIT)
  const reposMinimumHeures = Number(repos?.valeur)
  const heureNuitDebut = heures ? Number(heures[1]) : NaN
  const heureNuitFin = heures ? Number(heures[2]) : NaN
  if (!repos || !Number.isFinite(reposMinimumHeures) || reposMinimumHeures <= 0
    || !interdit || !heures || heureNuitDebut < 0 || heureNuitDebut > 23 || heureNuitFin < 0 || heureNuitFin > 23
    || preuveJeunes?.preuve !== PREUVE.LU || preuveNuit?.preuve !== PREUVE.LU) return null
  return { reposMinimumHeures, heureNuitDebut, heureNuitFin, articleRepos: repos.article, articleNuit: interdit.article, articlePlage: nuit.article, noteNuit: nuit.note || null }
}

export function ageAuJour(dateNaissance, jour) {
  const naissance = dateISO(dateNaissance)
  const date = dateISO(jour)
  if (!naissance || !date || naissance > date) return null
  const [an, mois, j] = naissance.split('-').map(Number)
  const [anJour, moisJour, jJour] = date.split('-').map(Number)
  return anJour - an - (moisJour < mois || (moisJour === mois && jJour < j) ? 1 : 0)
}

function minuitLocal(isoJour, fuseau) {
  const cible = Date.parse(`${isoJour}T00:00:00Z`)
  let instant = cible
  for (let i = 0; i < 3; i += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant))
    const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    const rendu = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second))
    instant = cible - (rendu - instant)
  }
  return instant
}

function jourSuivant(iso) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function chevauchementNuit(debut, fin, fuseau, heureNuitDebut, heureNuitFin, dateNaissance) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' })
  const jour = fmt.format(new Date(debut))
  let cursor = minuitLocal(jour, fuseau)
  let total = 0
  // Les sessions sont bornées à 24 h par le validateur ci-dessous.
  for (let i = 0; i < 3 && cursor < fin; i += 1) {
    const date = jourSuivant(fmt.format(new Date(cursor)))
    const nuitDebut = cursor + heureNuitDebut * 3600000
    const nuitFin = minuitLocal(date, fuseau) + heureNuitFin * 3600000
    let segmentDebut = Math.max(debut, nuitDebut)
    const segmentFin = Math.min(fin, nuitFin)
    while (segmentDebut < segmentFin) {
      const jourFait = fmt.format(new Date(segmentDebut))
      const minuitSuivant = minuitLocal(jourSuivant(jourFait), fuseau)
      const segmentFinJour = Math.min(segmentFin, minuitSuivant)
      const age = ageAuJour(dateNaissance, jourFait)
      if (age != null && age < 18) total += segmentFinJour - segmentDebut
      segmentDebut = segmentFinJour
    }
    cursor = minuitLocal(date, fuseau)
  }
  return total
}

/** Analyse prudente des repos entre sessions appariées et des heures de nuit
 * pour les salariés mineurs à la date de chaque fait. N'établit pas d'infraction. */
export function analyserProtectionMineurs({ pointages = [], dateNaissance, fuseau = 'UTC', jusqua = null, reposMinimumHeures = 12, heureNuitDebut = 21, heureNuitFin = 5 } = {}) {
  const limite = dateISO(jusqua)
  const lignes = [...pointages].filter(p => p?.check_time && p?.employee_id)
    .filter((p) => !limite || new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(p.check_time)) <= limite)
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))
  const entree = new Map()
  const sessions = []
  const incomplets = new Set()
  for (const p of lignes) {
    const t = new Date(p.check_time).getTime()
    if (!Number.isFinite(t)) continue
    const type = String(p.check_type || '').trim().toLowerCase()
    const jour = dateISO(new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)))
    if (ENTREES.has(type)) {
      if (entree.has(p.employee_id)) incomplets.add(jour)
      entree.set(p.employee_id, p)
    } else if (SORTIES.has(type)) {
      const e = entree.get(p.employee_id)
      if (!e) { incomplets.add(jour); continue }
      entree.delete(p.employee_id)
      const debut = new Date(e.check_time).getTime()
      const duree = (t - debut) / 3600000
      if (duree <= 0 || duree > 24) { incomplets.add(jour); continue }
      const dateDebut = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(debut))
      const dateFin = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t))
      sessions.push({ debut, fin: t, dateDebut, dateFin, entree: e, sortie: p })
    }
  }
  for (const e of entree.values()) {
    incomplets.add(new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(e.check_time)))
  }

  const reposCourts = []
  const travailNuit = []
  for (const session of sessions) {
    const nuitMs = chevauchementNuit(session.debut, session.fin, fuseau, heureNuitDebut, heureNuitFin, dateNaissance)
    if (nuitMs > 0) travailNuit.push({ ...session, minutesNuit: Math.round(nuitMs / 60000) })
  }
  const parEmploye = new Map()
  for (const session of sessions) {
    const liste = parEmploye.get(session.entree.employee_id) || []
    liste.push(session)
    parEmploye.set(session.entree.employee_id, liste)
  }
  for (const liste of parEmploye.values()) {
    liste.sort((a, b) => a.debut - b.debut)
    for (let i = 1; i < liste.length; i += 1) {
      const precedente = liste[i - 1]
      const suivante = liste[i]
      const reposHeures = (suivante.debut - precedente.fin) / 3600000
      const ageAReprise = ageAuJour(dateNaissance, suivante.dateDebut)
      if (reposHeures < Number(reposMinimumHeures) && reposHeures >= 0 && ageAReprise != null && ageAReprise < 18) {
        reposCourts.push({ precedente, suivante, reposHeures: Math.round(reposHeures * 60) / 60 })
      }
    }
  }
  return { reposCourts, travailNuit, incomplets: [...incomplets].sort(), nombreSessions: sessions.length }
}


export default analyserProtectionMineurs
