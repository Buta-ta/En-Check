import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
import { calculerReposQuotidien, signalConfigEnabled } from './policy.js'
import { classifierRappelRetraite } from './retirement.js'

const url = Deno.env.get('SUPABASE_URL') || ''
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const secret = Deno.env.get('RADAR_DAILY_REST_SECRET') || ''
const db = createClient(url, key, { auth: { persistSession: false } })
if (!url || !key) throw new Error('Supabase daily rest worker configuration is missing')

function equalSecret(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
function json(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}
function daysBetweenDates(start: string, end: string) {
  const a = Date.parse(`${start}T00:00:00Z`)
  const b = Date.parse(`${end}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null
}
function dateInZone(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant)
  const part = (type: string) => parts.find((item) => item.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}
function effectiveConfiguredRule(rows: any[], employeeId: string, date: string) {
  const applicable = (rows || []).filter((r) => r.date_effet <= date)
  const personals = applicable.filter((r) => r.employe_id === employeeId).sort((a,b) =>
    String(b.date_effet).localeCompare(String(a.date_effet)) || String(b.maj_le).localeCompare(String(a.maj_le)) || String(b.id).localeCompare(String(a.id)))
  const latestPersonal = personals[0]
  if (latestPersonal?.verrouille === true) return latestPersonal.valeur == null ? null : { ...latestPersonal, origine: 'employe' }
  const abandoned = latestPersonal?.valeur == null
  const candidates = applicable.filter((r) => r.employe_id == null || r.employe_id === employeeId)
    .filter((r) => !(abandoned && r.employe_id === employeeId))
    .sort((a,b) => String(b.date_effet).localeCompare(String(a.date_effet)) || String(b.maj_le).localeCompare(String(a.maj_le))
      || (a.employe_id ? 0 : 2) - (b.employe_id ? 0 : 2) || String(b.id).localeCompare(String(a.id)))
  const row = candidates[0]
  return row && row.valeur != null ? { ...row, origine: row.employe_id ? 'employe' : 'entreprise' } : null
}
function numericJson(value: unknown) {
  if (typeof value === 'number' || typeof value === 'string') return Number(value)
  if (value && typeof value === 'object' && 'valeur' in value) return Number((value as any).valeur)
  return NaN
}

async function rowsAll(table: string, select: string, apply: (query: any) => any) {
  const all: any[] = []
  for (let from = 0; ; from += 1000) {
    let query = db.from(table).select(select).range(from, from + 999)
    query = apply(query)
    const { data, error } = await query
    if (error) throw error
    all.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return all
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (secret.length < 32 || !equalSecret(request.headers.get('x-radar-daily-secret') || '', secret)) return json(401, { error: 'unauthorized' })

  const now = new Date()
  const since = new Date(now.getTime() - 72 * 3600000).toISOString()
  const until = new Date(now.getTime() + 1).toISOString()
  const counts = { employees: 0, signals: 0, unavailable: 0, retirementReminders: 0, contractReminders: 0 }
  try {
    const enterprises = await rowsAll('enterprises', 'id,timezone,country_code,is_active', (q) => q.eq('is_active', true))
    for (const enterprise of enterprises) {
      const { data: config, error: configError } = await db.from('radar_signal_config')
        .select('enabled').eq('enterprise_id', enterprise.id).eq('signal_code', 'repos_quotidien').maybeSingle()
      if (configError) throw configError
      const dailyRestEnabled = signalConfigEnabled(config)
      const { data: contractConfig, error: contractConfigError } = await db.from('radar_signal_config')
        .select('enabled').eq('enterprise_id', enterprise.id).eq('signal_code', 'echeance_contrat').maybeSingle()
      if (contractConfigError) throw contractConfigError
      const contractReminderEnabled = signalConfigEnabled(contractConfig)
      const timezone = enterprise.timezone || 'UTC'
      const localDate = dateInZone(now, timezone)
      const employees = await rowsAll('employees', 'id,enterprise_id,is_active,date_of_birth,contract_end_date', (q) => q.eq('enterprise_id', enterprise.id).eq('is_active', true))
      const [attendances, rules, settings, retirementSettings, trackingRows] = await Promise.all([
        rowsAll('attendances', 'id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,estimation_remplacee_le', (q) => q.eq('enterprise_id', enterprise.id).gte('check_time', since).lt('check_time', until).order('check_time')),
        rowsAll('encheck_regles_temps_travail', 'id,entreprise_id,employe_id,cle,valeur,date_effet,verrouille,maj_le', (q) => q.eq('entreprise_id', enterprise.id).eq('cle', 'repos_minimum_heures').lte('date_effet', localDate)),
        db.from('encheck_reglages_pointage').select('cle,valeur,enterprise_id').eq('cle','repos_quotidien_heures').or(`enterprise_id.eq.${enterprise.id},enterprise_id.is.null`),
        db.from('enterprise_retirement_settings').select('enterprise_id,enabled,lead_months').eq('enterprise_id',enterprise.id).maybeSingle(),
        rowsAll('employee_retirement_tracking','employee_id,enterprise_id,reminder_enabled,reminder_lead_months,birth_date_verified_at,verified_birth_date',(q) => q.eq('enterprise_id',enterprise.id)),
      ])
      if (settings.error) throw settings.error
      if (retirementSettings.error) throw retirementSettings.error
      const trackingByEmployee = new Map((trackingRows || []).map((row: any) => [row.employee_id,row]))
      const setting = (settings.data || []).find((row: any) => row.enterprise_id === enterprise.id)
        || (settings.data || []).find((row: any) => row.enterprise_id == null)
      const fallback = numericJson(setting?.valeur)
      for (const employee of employees) {
        counts.employees += 1
        const rule = effectiveConfiguredRule(rules, employee.id, localDate)
        const minimum = Number(rule?.valeur) > 0 ? Number(rule.valeur) : (Number.isFinite(fallback) && fallback > 0 ? fallback : null)
        const retirement = classifierRappelRetraite(employee, trackingByEmployee.get(employee.id), retirementSettings.data || null, now)
        if (retirement) {
          const { error } = await db.rpc('radar_retraite_rappel_enregistrer', {
            p_entreprise: enterprise.id, p_employe: employee.id, p_type: retirement.type,
            p_milestone: retirement.milestoneDate || null, p_delais: retirement.leadMonths,
            p_message: retirement.message, p_verified: retirement.verified,
          })
          if (error) throw error
          counts.retirementReminders += 1
        } else if (enterprise.country_code === 'BJ') {
          const { error } = await db.rpc('radar_retraite_rappels_resoudre', { p_entreprise: enterprise.id, p_employe: employee.id })
          if (error) throw error
        }
        const contractEnd = String(employee.contract_end_date || '').slice(0,10)
        const contractDays = contractEnd ? daysBetweenDates(localDate,contractEnd) : null
        if (contractReminderEnabled && contractDays != null && contractDays >= 0 && contractDays <= 30) {
          const { error } = await db.rpc('radar_contrat_echeance_enregistrer', {
            p_entreprise: enterprise.id,p_employe: employee.id,p_date_locale: localDate,p_jours: contractDays,
          })
          if (error) throw error
          counts.contractReminders += 1
        } else {
          const { error } = await db.rpc('radar_contrat_echeance_resoudre', { p_entreprise: enterprise.id,p_employe: employee.id })
          if (error) throw error
        }

        // Les rappels retraite et contrat sont indépendants du réglage du repos quotidien.
        if (!dailyRestEnabled) continue
        const employeeBadges = attendances.filter((row: any) => row.employee_id === employee.id)
        const result = calculerReposQuotidien(employeeBadges, minimum)
        if (result.status === 'unavailable') { counts.unavailable += 1; continue }
        if (result.status === 'compliant') {
          const { error } = await db.rpc('radar_repos_quotidien_resoudre', { p_entreprise: enterprise.id, p_employe: employee.id })
          if (error) throw error
          continue
        }
        if (result.status !== 'violation' || !result.gap || dateInZone(new Date(result.gap.end), timezone) !== localDate) continue
        const { error } = await db.rpc('radar_repos_quotidien_enregistrer', {
          p_entreprise: enterprise.id,
          p_employe: employee.id,
          p_date_locale: localDate,
          p_sortie: result.gap.start,
          p_reprise: result.gap.end,
          p_heures: result.gap.hours,
          p_minimum: result.gap.minimum,
          p_origine: rule?.origine || 'reglage_pointage',
          p_regle_id: rule?.id || null,
          p_date_effet: rule?.date_effet || null,
          p_pays: enterprise.country_code || null,
          p_fuseau: timezone,
        })
        if (error) throw error
        counts.signals += 1
      }
    }
    return json(200, { ok: true, ...counts })
  } catch {
    return json(500, { error: 'daily_rest_scan_failed', ...counts })
  }
})
