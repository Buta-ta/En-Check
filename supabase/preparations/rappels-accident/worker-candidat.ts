// CANDIDAT NON DÉPLOYÉ : cette fonction vit volontairement hors functions/.
// Prérequis non vérifiés : configuration, abonnement, politiques et revues SQL.
// Le déclenchement automatique n'est pas configuré par ce fichier.
import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
import { comparerSecret } from '../../functions/radar-notifications/policy.js'
import { traiterRappel } from './livraison-candidat.js'
import { envoyerEmailPrive } from './email-prive-candidat.js'

const url = Deno.env.get('SUPABASE_URL') || ''
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const workerSecret = Deno.env.get('RAPPEL_ACCIDENT_WORKER_SECRET') || ''
const brevoKey = Deno.env.get('BREVO_API_KEY') || ''
const mailFrom = Deno.env.get('MAIL_FROM') || ''
const mailFromName = Deno.env.get('MAIL_FROM_NAME') || 'En-Check'
const pushSecret = Deno.env.get('PUSH_TRIGGER_SECRET') || ''
const appUrl = (Deno.env.get('APP_URL') || 'https://en-check.vercel.app').replace(/\/+$/, '')
// Garde indépendante de la configuration : les droits d'une tâche différée
// ne sont pas encore revalidés selon le contrat de sécurité de production.
const AUTORISATION_DIFFEREE_VALIDEE: boolean = false
if (!url || !key || workerSecret.length < 32) throw new Error('Configuration worker absente')
const client = createClient(url, key, { auth: { persistSession: false } })
const lire = (result: any) => { if (result.error) throw new Error('Données indisponibles'); return result.data }

const services = {
  async commencer(id: string, canal: string) {
    return lire(await client.rpc('prototype_rappel_envoi_commencer', { p_rappel: id, p_canal: canal })) === true
  },
  async terminer(id: string, canal: string, etat: string, code: string | null) {
    if (lire(await client.rpc('prototype_rappel_envoi_terminer', { p_rappel: id, p_canal: canal, p_etat: etat, p_code: code })) !== true) throw new Error('Enregistrement indisponible')
  },
  async verifier(rappel: any, canal: string) {
    if (lire(await client.rpc('prototype_rappel_autorisation_valide', { p_rappel: rappel.id })) !== true) return null
    const admin = lire(await client.from('admins').select('id,user_id,is_active,role,alertes_email').eq('id', rappel.createur_id).maybeSingle())
    if (!admin?.user_id || admin.is_active !== true || !['admin', 'manager', 'super_admin'].includes(admin.role)) return null
    const [comptes, entreprise, lien, liaison, accident, retrait, abonnements, configuration] = await Promise.all([
      client.from('admins').select('id').eq('user_id', admin.user_id),
      client.from('enterprises').select('id,is_active,country_code').eq('id', rappel.entreprise_id).maybeSingle(),
      client.from('admin_entreprises').select('admin_id').eq('admin_id', admin.id).eq('enterprise_id', rappel.entreprise_id).eq('is_active', true),
      client.from('admin_permission_bindings').select('admin_id').eq('admin_id', admin.id),
      client.from('work_accidents').select('id').eq('id', rappel.accident_id).eq('enterprise_id', rappel.entreprise_id).maybeSingle(),
      client.from('encheck_accidents_retires').select('accident_id').eq('accident_id', rappel.accident_id),
      client.from('push_subscriptions').select('id').eq('user_id', admin.user_id).eq('user_type', 'admin').eq('is_active', true).limit(1),
      client.from('prototype_rappel_configuration').select('email_actif,push_actif').eq('singleton', true).maybeSingle(),
    ])
    const e = lire(entreprise); const config = lire(configuration)
    if (lire(comptes)?.length !== 1 || !e || e.is_active !== true || e.country_code !== 'BJ' || !lire(lien)?.length || lire(liaison)?.length || !lire(accident) || lire(retrait)?.length) return null
    if (canal === 'email' && (config?.email_actif !== true || admin.alertes_email === false || !brevoKey || !mailFrom)) return null
    if (canal === 'push' && (config?.push_actif !== true || !lire(abonnements)?.length || pushSecret.length < 32)) return null
    const auth = await client.auth.admin.getUserById(admin.user_id)
    if (auth.error) throw new Error('Compte indisponible')
    const user = auth.data?.user
    const bannissement = (user as (typeof user & { banned_until?: string | null }))?.banned_until
    if (!user || (bannissement && (!Number.isFinite(Date.parse(bannissement)) || Date.parse(bannissement) > Date.now()))) return null
    return { adminId: admin.id, userId: admin.user_id, autorise: true, email: user.email?.trim(), emailConfirme: !!user.email_confirmed_at }
  },
  async envoyer({ canal, entrepriseId, userId, email, message, rappelId, demarche, echeance }: any) {
    if (canal === 'email') {
      return envoyerEmailPrive({ email, demarche, echeance, appUrl, apiKey: brevoKey, mailFrom, mailFromName })
    }
    const body = {
      user_type: 'admin', enterprise_id: entrepriseId, user_ids: [userId], title: message.titre,
      body: message.detail, url: '/accidents-travail', tag: `rappel-${rappelId}`, severity: 'info',
    }
    const response = await fetch(`${url}/functions/v1/send-push`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-push-trigger-secret': pushSecret },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    })
    let data: any = {}
    try { data = await response.json() } catch { /* une réponse non lisible reste sans preuve d'acceptation */ }
    return { httpStatus: response.status, acceptes: data.sent, echecs: data.failed }
  },
}

Deno.serve(async request => {
  if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 })
  if (!comparerSecret(request.headers.get('x-rappel-secret') || '', workerSecret)) return Response.json({ error: 'unauthorized' }, { status: 401 })
  // Ne pas réclamer ou modifier les rappels tant que les droits ne sont pas établis.
  if (!AUTORISATION_DIFFEREE_VALIDEE) return Response.json({ error: 'autorisation_differee_non_validee' }, { status: 503 })
  try {
    // Laisse toute livraison potentiellement transmise en état incertain.
    lire(await client.rpc('prototype_rappel_reconcilier'))
    const rappels = lire(await client.rpc('prototype_rappel_reclamer', { p_limite: 20 })) || []
    const bilans = await Promise.allSettled(rappels.map((r: any) => traiterRappel(r, services)))
    return Response.json({ reclames: rappels.length, erreursTraitement: bilans.filter(b => b.status === 'rejected').length })
  } catch { return Response.json({ error: 'traitement_indisponible' }, { status: 500 }) }
})
