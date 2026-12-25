import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dateAgeRetraite, dateAvantMois } from './retraiteCnss'

const toIso = date => date.toISOString().slice(0, 10)

export async function chargerAlertesRetraite(employees, today = new Date()) {
  const parId = new Map((employees || []).filter(e => e?.id).map(e => [e.id, e]))
  if (!parId.size) return new Set()
  const ids = [...parId.keys()]
  const enterpriseIds = [...new Set([...parId.values()].map(e => e.enterprise_id).filter(Boolean))]
  if (!enterpriseIds.length) return new Set()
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
  const todayIso = toIso(today)
  const active = new Set()

  for (const employee of parId.values()) {
    const enterprise = employee.enterprises || employee.enterprise || {}
    if ((enterprise.country_code || employee.country_code) !== 'BJ') continue
    const item = tracking.get(employee.id)
    const birthDate = employee.date_of_birth
    if (!item?.birth_date_verified_at || item.verified_birth_date !== birthDate || !birthDate) continue
    const general = settings.get(employee.enterprise_id) || { enabled: true, lead_months: [12, 6, 3] }
    const enabled = item.reminder_enabled == null ? general.enabled !== false : item.reminder_enabled === true
    if (!enabled) continue
    const leadMonths = item.reminder_enabled === true
      ? (Array.isArray(item.reminder_lead_months) && item.reminder_lead_months.length ? item.reminder_lead_months : [])
      : (Array.isArray(general.lead_months) && general.lead_months.length ? general.lead_months : [12, 6, 3])
    const milestone = dateAgeRetraite(birthDate, 60)
    const validLeadMonths = leadMonths.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 24)
    const alertStart = milestone && validLeadMonths.length
      ? dateAvantMois(milestone, Math.max(...validLeadMonths))
      : null
    if (alertStart && alertStart <= todayIso && todayIso <= milestone) active.add(employee.id)
  }
  return active
}

export function useRetirementAlerts(employees = []) {
  const key = useMemo(() => [...new Set((employees || []).filter(e => e?.id).map(e => `${e.id}:${e.enterprise_id || ''}:${e.date_of_birth || ''}:${e.enterprises?.country_code || e.country_code || ''}`))].sort().join('|'), [employees])
  const [resultat, setResultat] = useState({ key: '', active: new Set() })
  useEffect(() => {
    let alive = true
    const list = [...new Map((employees || []).filter(e => e?.id).map(e => [e.id, e])).values()]
    chargerAlertesRetraite(list).then(active => {
      if (alive) setResultat({ key, active })
    }).catch(() => {
      // Une panne ou une lecture refusée ne devient jamais un signal d'alerte fabriqué.
      if (alive) setResultat({ key, active: new Set() })
    })
    return () => { alive = false }
    // La liste est suivie par sa clé stable (identité, entreprise, naissance, pays).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { alertesRetraite: resultat.key === key ? resultat.active : new Set(), alertesRetraiteChargees: resultat.key === key }
}
