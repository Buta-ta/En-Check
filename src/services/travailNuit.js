import { DOMAINE_HS, DOMAINE_NUIT, DOMAINE_TEMPS, preuveDuDomaine, reglePays } from '../lib/conformiteTempsTravail'
import { PREUVE } from '../lib/socleJuridique'

const ENTREES = new Set(['in', 'i', 'entree', 'entrée'])
const SORTIES = new Set(['out', 'o', 'sortie'])

function jourLocal(instant, fuseau) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(instant))
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
function minuitLocal(jour, fuseau) {
  const cible = Date.parse(`${jour}T00:00:00Z`)
  let instant = cible
  for (let i = 0; i < 3; i += 1) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant)).map(x => [x.type, x.value]))
    instant = cible - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - instant)
  }
  return instant
}
function lendemain(jour) { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }
function debutSemaine(jour) { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
function parsePlage(valeur) { const m = String(valeur || '').match(/(\d{1,2})\s*h?\s*→\s*(\d{1,2})\s*h?/i); return m ? { debut: +m[1], fin: +m[2] } : null }
function estMineur(dateNaissance, jour) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateNaissance || '').slice(0, 10))) return false
  const naissance = String(dateNaissance).slice(0, 10)
  const [an, mois, j] = naissance.split('-').map(Number)
  const [aa, mm, jj] = jour.split('-').map(Number)
  return aa - an - (mm < mois || (mm === mois && jj < j) ? 1 : 0) < 18
}

/** Détecte les segments nocturnes appariés. Les résultats sont indicatifs, jamais une conclusion de paie. */
export function minutesNuitHorairePlanifie({ debut, fin, pauseDebut = null, pauseFin = null, codePays } = {}) {
  const plage = parsePlage(reglePays(codePays, DOMAINE_NUIT, 'plage_nuit')?.valeur)
  if (!plage || preuveDuDomaine(codePays, DOMAINE_NUIT)?.preuve !== PREUVE.LU) return null
  const minutes = (value) => { const m = String(value || '').match(/^(\d{1,2}):([0-5]\d)/); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
  const start = minutes(debut), finBrute = minutes(fin)
  if (start == null || finBrute == null) return null
  const end = finBrute <= start ? finBrute + 1440 : finBrute
  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c))
  let night = 0
  for (let n = -1; n <= 1; n += 1) night += overlap(start, end, n * 1440 + plage.debut * 60, n * 1440 + 1440 + plage.fin * 60)
  const pauseStart = minutes(pauseDebut), pauseEndRaw = minutes(pauseFin)
  if (pauseStart != null && pauseEndRaw != null) {
    const pauseEnd = pauseEndRaw <= pauseStart ? pauseEndRaw + 1440 : pauseEndRaw
    for (let n = -1; n <= 1; n += 1) night -= overlap(pauseStart, pauseEnd, n * 1440 + plage.debut * 60, n * 1440 + 1440 + plage.fin * 60)
  }
  return Math.max(0, Math.round(night))
}

export function analyserTravailNuit({ pointages = [], fuseau = 'UTC', codePays, dateNaissance = null, jusqua = null, joursFeries = [], seuilHebdomadaireHeures = null } = {}) {
  const plage = parsePlage(reglePays(codePays, DOMAINE_NUIT, 'plage_nuit')?.valeur)
  const preuveNuit = preuveDuDomaine(codePays, DOMAINE_NUIT)
  const preuveHs = preuveDuDomaine(codePays, DOMAINE_HS)
  const seuilLegal = reglePays(codePays, DOMAINE_TEMPS, 'duree_hebdomadaire')
  const seuil = Number(seuilHebdomadaireHeures) || (seuilLegal && preuveDuDomaine(codePays, DOMAINE_TEMPS)?.preuve === PREUVE.LU ? Number(seuilLegal.valeur) : null)
  if (!plage || preuveNuit?.preuve !== PREUVE.LU) return { disponible: false, segments: [], incomplets: pointages.length ? ['plage ou source juridique non vérifiée'] : [] }
  const feries = new Set(joursFeries)
  const derniereDate = jusqua ? lendemain(jusqua) : null
  const sorted = [...pointages].filter(p => p?.check_time)
    .filter(p => !derniereDate || jourLocal(new Date(p.check_time).getTime(), fuseau) <= derniereDate)
    .sort((a,b) => new Date(a.check_time) - new Date(b.check_time))
  const open = new Map(), sessions = [], incomplets = new Set()
  for (const p of sorted) {
    const t = new Date(p.check_time).getTime(); if (!Number.isFinite(t)) continue
    const id = p.employee_id || 'employee'
    const type = String(p.check_type || '').trim().toLowerCase()
    if (ENTREES.has(type)) { if (open.has(id)) incomplets.add(jourLocal(t, fuseau)); else open.set(id, t) }
    else if (SORTIES.has(type)) {
      if (!open.has(id)) { incomplets.add(jourLocal(t, fuseau)); continue }
      const start = open.get(id); open.delete(id)
      if (jusqua && jourLocal(start, fuseau) > jusqua) continue
      if (t <= start || t - start > 24 * 3600000) { incomplets.add(jourLocal(t, fuseau)); continue }
      sessions.push({ start, end: t })
    }
  }
  for (const t of open.values()) {
    const jour = jourLocal(t, fuseau)
    if (!jusqua || jour <= jusqua) incomplets.add(jour)
  }
  const usedByWeek = new Map(), segments = []
  for (const s of sessions) {
    let cursor = s.start
    while (cursor < s.end) {
      const date = jourLocal(cursor, fuseau), midnight = minuitLocal(lendemain(date), fuseau), end = Math.min(s.end, midnight)
      const week = debutSemaine(date), prior = usedByWeek.get(week) || 0
      const dayStart = minuitLocal(date, fuseau)
      const nightStart = dayStart + plage.debut * 3600000
      const nightEnd = dayStart + 24 * 3600000 + plage.fin * 3600000
      const from = Math.max(cursor, nightStart), to = Math.min(end, nightEnd)
      if (to > from && !estMineur(dateNaissance, date)) {
        const threshold = seuil == null ? null : seuil * 3600000
        const cumulativeStart = prior + (from - cursor)
        const cumulativeEnd = cumulativeStart + (to - from)
        const overtimeDuration = threshold == null ? null : Math.max(0, cumulativeEnd - Math.max(cumulativeStart, threshold))
        const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
        segments.push({ date, debut: from, fin: to, minutes: Math.round((to-from)/60000), minutesHS: overtimeDuration == null ? null : Math.round(overtimeDuration/60000), jourSemaine: dow, dimanche: dow === 0, ferie: feries.has(date), heuresSupplementaires: overtimeDuration == null ? null : overtimeDuration > 0, qualificationHSDisponible: overtimeDuration != null && preuveHs?.preuve === PREUVE.LU })
      }
      usedByWeek.set(week, prior + (end - cursor))
      cursor = end
    }
  }
  return { disponible: true, plage, article: reglePays(codePays, DOMAINE_NUIT, 'plage_nuit')?.article, segments, incomplets: [...incomplets].sort(), seuilHebdomadaireHeures: seuil, articlesHS: ['majoration_nuit_semaine', 'majoration_nuit_dimanche_ferie'].map(k => reglePays(codePays, DOMAINE_HS, k)).filter(Boolean) }
}
