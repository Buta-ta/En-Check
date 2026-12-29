const DATE = /^\d{4}-\d{2}-\d{2}$/
const YEAR = /^(19|20)\d{2}$/
const validMonths = (value) => (Array.isArray(value) ? value : []).map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 24)
function milestone60(iso) {
  if (!DATE.test(String(iso || ''))) return null
  const [y,m,d] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y + 60,m,0,12)).getUTCDate()
  return `${y + 60}-${String(m).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`
}
function minusMonths(iso, months) {
  const [y,m,d] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y,m - 1 - months,1,12))
  const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0,12)).getUTCDate()
  date.setUTCDate(Math.min(d,last))
  return date.toISOString().slice(0,10)
}

// Same meaning as the existing HR classifier: reminder only, no eligibility
// or pension conclusion. Missing/unverified source is explicitly partial.
export function classifierRappelRetraite(employee, tracking, setting, today = new Date()) {
  if ((employee?.country_code || employee?.enterprises?.country_code) !== 'BJ') return null
  const general = setting || { enabled: true, lead_months: [12,6,3] }
  const enabled = tracking?.reminder_enabled == null ? general.enabled !== false : tracking.reminder_enabled === true
  if (!enabled) return null
  const leadMonths = validMonths(tracking?.reminder_enabled === true
    ? tracking.reminder_lead_months
    : general.lead_months)
  const birth = String(employee?.date_of_birth || '').trim()
  const todayIso = today.toISOString().slice(0,10)
  const verified = Boolean(tracking?.birth_date_verified_at && tracking?.verified_birth_date === birth)

  if (DATE.test(birth)) {
    const milestone = milestone60(birth)
    if (!milestone || !leadMonths.length) return null
    const start = minusMonths(milestone, Math.max(...leadMonths))
    if (todayIso < start || todayIso > milestone) return null
    return {
      type: verified ? 'confirmed' : 'verify', milestoneDate: verified ? milestone : null,
      leadMonths, verified,
      message: verified
        ? `Rappel retraite préparatoire — repère estimé le ${milestone}. Délai configuré : ${Math.max(...leadMonths)} mois. À confirmer auprès de la CNSS.`
        : 'Vérification RH à faire — repère de retraite à confirmer. Date de naissance non vérifiée; aucune échéance précise n’est affirmée.',
    }
  }
  if (YEAR.test(birth)) {
    const by = Number(birth), year = today.getUTCFullYear()
    const youngest = year - by - 1, oldest = year - by
    const leadYears = Math.max(1, Math.ceil((leadMonths.length ? Math.max(...leadMonths) : 12) / 12))
    if (oldest < 60 - leadYears || youngest > 60) return null
    return { type: 'year_only', milestoneDate: null, leadMonths, verified: false,
      message: `Âge estimé : ${youngest}–${oldest} ans — année de naissance seulement; date et échéance à vérifier. Aucune conclusion d’admissibilité.` }
  }
  return { type: 'missing', milestoneDate: null, leadMonths, verified: false,
    message: 'Date de naissance à renseigner pour préparer un rappel RH; aucune échéance n’est calculée.' }
}
