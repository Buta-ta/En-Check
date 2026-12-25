import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dateAgeRetraite, dateAvantMois } from './retraiteCnss'

const toIso = date => date.toISOString().slice(0, 10)
const DATE_COMPLETE = /^\d{4}-\d{2}-\d{2}$/
const ANNEE_SEULE = /^(19|20)\d{2}$/
const validLeadMonths = months => (Array.isArray(months) ? months : [])
  .map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 24)

function ageDansLaFenetre(date, todayIso, leadMonths) {
  const milestone = dateAgeRetraite(date, 60)
  const lead = validLeadMonths(leadMonths)
  if (!milestone || !lead.length) return null
  const start = dateAvantMois(milestone, Math.max(...lead))
  return start && start <= todayIso && todayIso <= milestone ? milestone : null
}

function reminderSettings(employee, tracking, settings) {
  const general = settings.get(employee.enterprise_id) || { enabled: true, lead_months: [12, 6, 3] }
  const enabled = tracking?.reminder_enabled == null ? general.enabled !== false : tracking.reminder_enabled === true
  const leadMonths = tracking?.reminder_enabled === true
    ? (Array.isArray(tracking.reminder_lead_months) && tracking.reminder_lead_months.length ? tracking.reminder_lead_months : [])
    : (Array.isArray(general.lead_months) && general.lead_months.length ? general.lead_months : [12, 6, 3])
  return { enabled, leadMonths: validLeadMonths(leadMonths) }
}

/**
 * Produces a reminder classification, never an eligibility decision.
 * Partial/unverified birth dates can only create a prompt to verify HR data.
 */
export function classifierAlerteRetraite(employee, tracking, settings, today = new Date()) {
  const enterprise = employee?.enterprises || employee?.enterprise || {}
  if ((enterprise.country_code || employee?.country_code) !== 'BJ') return null
  const { enabled, leadMonths } = reminderSettings(employee, tracking, settings)
  if (!enabled) return null
  const birthDate = String(employee?.date_of_birth || '').trim()
  const todayIso = toIso(today)
  const verified = Boolean(tracking?.birth_date_verified_at && tracking?.verified_birth_date === birthDate)

  if (DATE_COMPLETE.test(birthDate)) {
    const milestone = dateAgeRetraite(birthDate, 60)
    if (!milestone) return { type: 'missing', message: 'Date de naissance à renseigner ou corriger.' }
    const inWindow = ageDansLaFenetre(birthDate, todayIso, leadMonths)
    if (!inWindow) return null
    if (verified) {
      return {
        type: 'confirmed', milestoneDate: milestone, leadMonths,
        message: `Rappel retraite préparatoire — échéance estimée le ${milestone}. Délai configuré : ${Math.max(...leadMonths)} mois. À confirmer auprès de la CNSS.`,
      }
    }
    return {
      type: 'verify', leadMonths,
      message: 'Vérification RH à faire — cet employé pourrait approcher du repère de 60 ans. Date de naissance non vérifiée; échéance à confirmer.',
    }
  }

  if (ANNEE_SEULE.test(birthDate)) {
    const birthYear = Number(birthDate)
    const currentYear = today.getUTCFullYear()
    const youngestAge = currentYear - birthYear - 1
    const oldestAge = currentYear - birthYear
    const yearsBeforeReminder = Math.max(1, Math.ceil((leadMonths.length ? Math.max(...leadMonths) : 12) / 12))
    if (oldestAge < 60 - yearsBeforeReminder || youngestAge > 60) return null
    return {
      type: 'year_only', ageRange: [youngestAge, oldestAge], leadMonths,
      message: `Âge estimé : ${youngestAge}–${oldestAge} ans (environ ${oldestAge} ans) — date complète à vérifier. Aucune échéance précise n’est calculée.`,
    }
  }

  return { type: 'missing', message: 'Date de naissance à renseigner.' }
}

export async function chargerAlertesRetraite(employees, today = new Date()) {
  const parId = new Map((employees || []).filter(e => e?.id).map(e => [e.id, e]))
  if (!parId.size) return new Map()
  const ids = [...parId.keys()]
  const enterpriseIds = [...new Set([...parId.values()].map(e => e.enterprise_id).filter(Boolean))]
  if (!enterpriseIds.length) return new Map()
  const [trackingResult, settingsResult] = await Promise.all([
    supabase.from('employee_retirement_tracking')
      .select('employee_id,enterprise_id,reminder_enabled,reminder_lead_months,birth_date_verified_at,verified_birth_date')
      .in('employee_id', ids),
    supabase.from('enterprise_retirement_settings')
      .select('enterprise_id,enabled,lead_months')
      .in('enterprise_id', enterpriseIds),
  ])
  if (trackingResult.error) throw trackingResult.error
  if (settingsResult.error) throw settingsResult.error
  const tracking = new Map((trackingResult.data || []).map(row => [row.employee_id, row]))
  const settings = new Map((settingsResult.data || []).map(row => [row.enterprise_id, row]))
  const alerts = new Map()
  for (const employee of parId.values()) {
    const alert = classifierAlerteRetraite(employee, tracking.get(employee.id), settings, today)
    if (alert) alerts.set(employee.id, alert)
  }
  return alerts
}

export function useRetirementAlerts(employees = []) {
  const key = useMemo(() => [...new Set((employees || []).filter(e => e?.id).map(e => `${e.id}:${e.enterprise_id || ''}:${e.date_of_birth || ''}:${e.enterprises?.country_code || e.country_code || ''}`))].sort().join('|'), [employees])
  const [resultat, setResultat] = useState({ key: '', active: new Map() })
  useEffect(() => {
    let alive = true
    const list = [...new Map((employees || []).filter(e => e?.id).map(e => [e.id, e])).values()]
    chargerAlertesRetraite(list).then(active => {
      if (alive) setResultat({ key, active })
    }).catch(() => {
      // Une panne ou une lecture refusée ne devient jamais un signal d'alerte fabriqué.
      if (alive) setResultat({ key, active: new Map() })
    })
    return () => { alive = false }
    // La liste est suivie par sa clé stable (identité, entreprise, naissance, pays).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { alertesRetraite: resultat.key === key ? resultat.active : new Map(), alertesRetraiteChargees: resultat.key === key }
}
