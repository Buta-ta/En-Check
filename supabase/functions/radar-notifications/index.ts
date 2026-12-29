import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
import { classerLivraison, comparerSecret } from './policy.js'

const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const workerSecret = Deno.env.get('RADAR_NOTIFICATION_SECRET') || ''
const emailSecret = Deno.env.get('EMAIL_TRIGGER_SECRET') || ''
const pushSecret = Deno.env.get('PUSH_TRIGGER_SECRET') || ''
const appUrl = (Deno.env.get('APP_URL') || 'https://en-check.vercel.app').replace(/\/+$/, '')
const client = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
const batchSize = 20

if (!supabaseUrl || !serviceKey) throw new Error('Supabase worker configuration is missing')

function json(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function gravitePush(value: string): 'info' | 'warning' | 'critical' {
  if (value === 'critical') return 'critical'
  if (value === 'warning') return 'warning'
  return 'info'
}

async function cancel(id: string, reason: string) {
  const { error } = await client.from('radar_notification_deliveries')
    .update({ status: 'cancelled', last_error_code: reason, updated_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'sending')
  if (error) throw error
}

async function preferenceStillEnabled(delivery: any, signalCode: string) {
  const { data: admins, error: adminError } = await client.from('admins')
    .select('id,user_id,email,role,is_active,alertes_email')
    .eq('id', delivery.admin_id).maybeSingle()
  if (adminError) throw adminError
  const admin = admins
  if (!admin || admin.is_active !== true || !['admin', 'manager', 'super_admin'].includes(admin.role)) return { enabled: false, admin: null }

  const { data: links, error: linkError } = await client.from('admin_entreprises')
    .select('admin_id').eq('admin_id', admin.id).eq('enterprise_id', delivery.enterprise_id).eq('is_active', true).limit(1)
  if (linkError) throw linkError
  if (!links?.length) return { enabled: false, admin }

  const { data: rows, error: preferenceError } = await client.from('radar_notification_preferences')
    .select('signal_code,email_enabled,push_enabled')
    .eq('enterprise_id', delivery.enterprise_id).eq('admin_id', admin.id)
    .in('signal_code', [signalCode, 'all'])
  if (preferenceError) throw preferenceError
  const preference = (rows || []).find((row: any) => row.signal_code === signalCode)
    || (rows || []).find((row: any) => row.signal_code === 'all')
  const enabled = delivery.channel === 'email' ? preference?.email_enabled === true : preference?.push_enabled === true
  return { enabled, admin }
}

async function sendEmail(delivery: any, signal: any, admin: any, enterpriseName: string, employeeName: string | null) {
  if (!emailSecret || emailSecret.length < 32 || admin.alertes_email === false || !admin.user_id) {
    return { outcome: 'failed', error: 'email_preference_or_secret_unavailable', reference: null }
  }
  const { data, error } = await client.auth.admin.getUserById(admin.user_id)
  if (error) throw error
  const user = data?.user
  const address = typeof user?.email === 'string' ? user.email.trim() : ''
  if (!address || !user?.email_confirmed_at || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) {
    return { outcome: 'failed', error: 'verified_email_unavailable', reference: null }
  }
  const response = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-email-secret': emailSecret },
    body: JSON.stringify({
      enterprise_id: delivery.enterprise_id,
      destinataires: [address],
      sujet: `[EnCHECK] ${signal.title}`,
      lien: `${appUrl}/signaux`,
      lignes: [{
        titre: signal.title,
        detail: [
          enterpriseName,
          signal.detail,
          signal.legal_reference ? `Référence de droit : ${signal.legal_reference}${signal.legal_effective_date ? ` · applicable depuis le ${signal.legal_effective_date}` : ''}` : null,
          !signal.legal_reference && signal.legal_rule_key ? 'Aucune citation d’article validée n’est associée à ce signal.' : null,
        ].filter(Boolean).join(' · '),
        quand: signal.detected_at,
        gravite: signal.severity,
        type: 'radar',
        employe: employeeName || undefined,
      }],
    }),
    signal: AbortSignal.timeout(15000),
  })
  let result: any = {}
  try { result = await response.json() } catch { /* result classified below */ }
  const decision = classerLivraison({ httpStatus: response.status, acceptes: result.envoyes, echecs: result.echecs })
  return {
    ...decision,
    error: decision.error || (result?.error ? String(result.error).slice(0, 120) : null),
    reference: result.journal_id || null,
  }
}

async function sendPush(delivery: any, signal: any, admin: any) {
  if (!pushSecret || pushSecret.length < 32 || !admin.user_id) {
    return { outcome: 'failed', error: 'push_secret_or_identity_unavailable', reference: null }
  }
  const response = await fetch(`${supabaseUrl}/functions/v1/send-push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-push-trigger-secret': pushSecret },
    body: JSON.stringify({
      user_type: 'admin', enterprise_id: delivery.enterprise_id, user_ids: [admin.user_id],
      title: signal.title, body: signal.detail || 'Ouvrez En-Check pour consulter le signal.',
      url: '/signaux', tag: `radar-${signal.id}`, severity: gravitePush(signal.severity),
      requireInteraction: signal.severity === 'critical',
    }),
    signal: AbortSignal.timeout(15000),
  })
  let result: any = {}
  try { result = await response.json() } catch { /* result classified below */ }
  const decision = classerLivraison({ httpStatus: response.status, acceptes: result.sent, echecs: result.failed })
  return {
    ...decision,
    error: decision.error === `http_${response.status}` && response.ok
      ? 'no_active_push_subscription'
      : decision.error,
    reference: null,
  }
}

async function processDelivery(delivery: any) {
  const { data: signal, error: signalError } = await client.from('radar_signals')
    .select('id,enterprise_id,signal_code,title,detail,severity,status,valid_until,detected_at,target_type,target_id,legal_reference,legal_rule_key,legal_effective_date')
    .eq('id', delivery.signal_id).maybeSingle()
  if (signalError) throw signalError
  if (!signal || signal.status !== 'open' || new Date(signal.valid_until).getTime() <= Date.now()) {
    await cancel(delivery.id, 'signal_resolved_or_expired')
    return 'cancelled'
  }

  const { enabled, admin } = await preferenceStillEnabled(delivery, signal.signal_code)
  if (!enabled || !admin) {
    await cancel(delivery.id, 'recipient_no_longer_eligible')
    return 'cancelled'
  }

  const { data: enterprise, error: enterpriseError } = await client.from('enterprises')
    .select('name').eq('id', delivery.enterprise_id).maybeSingle()
  if (enterpriseError) throw enterpriseError

  let employeeName: string | null = null
  if (signal.target_type === 'employee' && signal.target_id) {
    const { data: employee } = await client.from('employees')
      .select('first_name,last_name')
      .eq('id', signal.target_id)
      .eq('enterprise_id', delivery.enterprise_id)
      .eq('is_active', true)
      .maybeSingle()
    employeeName = [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || null
  }

  let result
  try {
    result = delivery.channel === 'email'
      ? await sendEmail(delivery, signal, admin, enterprise?.name || 'Entreprise', employeeName)
      : await sendPush(delivery, signal, admin)
  } catch {
    result = { outcome: 'uncertain', error: `${delivery.channel}_transport_uncertain`, reference: null }
  }
  const { error: recordError } = await client.rpc('radar_notification_tentative_enregistrer', {
    p_delivery: delivery.id,
    p_outcome: result.outcome,
    p_error_code: result.error,
    p_provider_reference: result.reference,
  })
  if (recordError) throw recordError
  return result.outcome
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (workerSecret.length < 32 || !comparerSecret(request.headers.get('x-radar-secret') || '', workerSecret)) {
    return json(401, { error: 'unauthorized' })
  }

  const { data: deliveries, error } = await client.rpc('radar_notification_reclamer', { p_limite: batchSize })
  if (error) return json(500, { error: 'queue_unavailable' })
  const result = { claimed: deliveries?.length || 0, accepted: 0, failed: 0, uncertain: 0, cancelled: 0 }
  await Promise.all((deliveries || []).map(async (delivery: any) => {
    try {
      const status = await processDelivery(delivery)
      if (status === 'accepted') result.accepted += 1
      else if (status === 'failed') result.failed += 1
      else if (status === 'uncertain') result.uncertain += 1
      else result.cancelled += 1
    } catch {
      // L'étape qui a échoué peut avoir eu lieu après l'acceptation fournisseur.
      // L'état reste donc incertain et ne sera pas renvoyé automatiquement.
      const { error: markError } = await client.rpc('radar_notification_tentative_enregistrer', {
        p_delivery: delivery.id, p_outcome: 'uncertain', p_error_code: 'worker_processing_uncertain', p_provider_reference: null,
      })
      if (markError) {
        await client.from('radar_notification_deliveries')
          .update({ status: 'uncertain', last_error_code: 'worker_result_unrecorded', updated_at: new Date().toISOString() })
          .eq('id', delivery.id).eq('status', 'sending')
      }
      result.uncertain += 1
    }
  }))
  return json(200, { ok: true, ...result })
})
