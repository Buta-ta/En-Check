const TYPE_ENTREE = new Set(['in', 'i', 'entree', 'entrée'])
const TYPE_SORTIE = new Set(['out', 'o', 'sortie'])
const REPOS_PAR_DEFAUT_HEURES = 24

function jourLocal(instant, fuseau = 'UTC') {
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(instant))
    const v = Object.fromEntries(p.map(({ type, value }) => [type, value]))
    return `${v.year}-${v.month}-${v.day}`
  } catch { return null }
}

function lundiDe(date) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

function minuitLocal(date, fuseau) {
  const cibleUtc = Date.parse(`${date}T00:00:00Z`)
  let instant = cibleUtc
  for (let i = 0; i < 2; i += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(instant))
    const v = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    const renduCommeUtc = Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day), Number(v.hour), Number(v.minute), Number(v.second))
    instant = cibleUtc - (renduCommeUtc - instant)
  }
  return instant
}

/**
 * Contrôle prudent, par semaine civile complète. Une absence de badge seule ne
 * prouve pas du travail ni du repos : pour conclure qu'aucun repos de 24 h n'a
 * été identifié, il faut au moins une session appariée sur chacun des 7 jours.
 */
export function analyserReposHebdomadaire({ pointages = [], fuseau = 'UTC', debut = null, fin = null, embauche = null, reposMinimumHeures = REPOS_PAR_DEFAUT_HEURES } = {}) {
  const reposMinimumSecondes = Number(reposMinimumHeures) * 3600
  if (!Number.isFinite(reposMinimumSecondes) || reposMinimumSecondes <= 0) return []
  const sessions = []
  const joursAvecTravail = new Set()
  const entree = new Map()
  const incomplets = new Set()
  const lignes = [...pointages].filter(p => p?.check_time && p?.employee_id)
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))
  for (const p of lignes) {
    const type = String(p.check_type || '').trim().toLowerCase()
    const instant = new Date(p.check_time).getTime()
    if (!Number.isFinite(instant)) continue
    if (TYPE_ENTREE.has(type)) {
      if (entree.has(p.employee_id)) incomplets.add(jourLocal(entree.get(p.employee_id).check_time, fuseau))
      entree.set(p.employee_id, p)
    } else if (TYPE_SORTIE.has(type)) {
      const e = entree.get(p.employee_id)
      if (!e) { incomplets.add(jourLocal(p.check_time, fuseau)); continue }
      entree.delete(p.employee_id)
      const start = new Date(e.check_time).getTime()
      const elapsed = (instant - start) / 1000
      if (elapsed <= 0 || elapsed > 24 * 3600) {
        incomplets.add(jourLocal(e.check_time, fuseau)); incomplets.add(jourLocal(p.check_time, fuseau)); continue
      }
      sessions.push({ employeeId: p.employee_id, start, end: instant })
      const date = jourLocal(e.check_time, fuseau)
      if (date) joursAvecTravail.add(date)
      const dateFin = jourLocal(p.check_time, fuseau)
      if (dateFin) joursAvecTravail.add(dateFin)
    }
  }
  for (const e of entree.values()) incomplets.add(jourLocal(e.check_time, fuseau))

  const bornes = [...joursAvecTravail, ...incomplets].filter(Boolean).sort()
  if (!debut || !fin) return []
  const premiersJours = new Set(bornes)
  const premiere = lundiDe(debut)
  const derniere = lundiDe(fin)
  const resultat = []
  for (let lundi = premiere; lundi <= derniere;) {
    const dLundi = new Date(`${lundi}T12:00:00Z`)
    const dimancheDate = new Date(dLundi.getTime())
    dimancheDate.setUTCDate(dimancheDate.getUTCDate() + 6)
    const dimanche = dimancheDate.toISOString().slice(0, 10)
    const debutSemaineDansPeriode = dimanche >= debut
    const finSemaineDansPeriode = lundi <= fin
    const completDansPeriode = lundi >= debut && dimanche <= fin
    const emploiCouvre = !embauche || String(embauche).slice(0, 10) <= dimanche
    const semaineAvecDonnees = [...joursAvecTravail].some(j => j >= lundi && j <= dimanche)
    const semaineCourante = fin >= lundi && fin <= dimanche
    if (debutSemaineDansPeriode && finSemaineDansPeriode && emploiCouvre && (semaineAvecDonnees || semaineCourante)) {
      const attendu = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(dLundi.getTime())
        d.setUTCDate(d.getUTCDate() + i)
        return d.toISOString().slice(0, 10)
      })
      const tousJoursDocumentes = attendu.every(jour => premiersJours.has(jour) && !incomplets.has(jour))
      const debutMs = minuitLocal(lundi, fuseau)
      const jourSuivantDimanche = new Date(`${dimanche}T12:00:00Z`)
      jourSuivantDimanche.setUTCDate(jourSuivantDimanche.getUTCDate() + 1)
      const finMs = minuitLocal(jourSuivantDimanche.toISOString().slice(0, 10), fuseau) - 1
      const dansSemaine = sessions.filter(s => s.end >= debutMs && s.start <= finMs)
        .map(s => ({ start: Math.max(s.start, debutMs), end: Math.min(s.end, finMs) }))
        .sort((a, b) => a.start - b.start)
      let reposIdentifie = dansSemaine.length > 0 && (
        (dansSemaine[0].start - debutMs) / 1000 >= reposMinimumSecondes
        || (finMs - dansSemaine[dansSemaine.length - 1].end) / 1000 >= reposMinimumSecondes
      )
      for (let i = 1; i < dansSemaine.length; i += 1) {
        if ((dansSemaine[i].start - dansSemaine[i - 1].end) / 1000 >= reposMinimumSecondes) {
          reposIdentifie = true
          break
        }
      }
      const badgeIncompletDansSemaine = attendu.some(jour => incomplets.has(jour))
      const etat = completDansPeriode && reposIdentifie && !badgeIncompletDansSemaine
        ? 'repos_identifie'
        : completDansPeriode && tousJoursDocumentes && !badgeIncompletDansSemaine
          ? 'aucun_repos_identifie'
          : 'controle_incomplet'
      resultat.push({ lundi, dimanche, etat, alerte: etat !== 'repos_identifie', joursAvecPointage: attendu.filter(j => premiersJours.has(j)).length })
    }
    dLundi.setUTCDate(dLundi.getUTCDate() + 7)
    lundi = dLundi.toISOString().slice(0, 10)
  }
  return resultat
}

export default analyserReposHebdomadaire
