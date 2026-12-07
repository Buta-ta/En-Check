import { courrielConfirmation } from '../_shared/courriel-identite.js'
// Aucun SDK distant : cette fonction est déployable comme un seul fichier.
const url = Deno.env.get('SUPABASE_URL') || ''
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const app = (Deno.env.get('APP_URL') || 'https://en-check.vercel.app').replace(/\/+$/, '')
const origins = [new URL(app).origin, ...(Deno.env.get('PUSH_ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)]
const apiKey = Deno.env.get('BREVO_API_KEY') || ''
const from = Deno.env.get('MAIL_FROM') || ''
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const hash = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
async function base(path: string, method = 'GET', body?: unknown) {
  const r = await fetch(`${url}/rest/v1/${path}`, { method, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  if (!r.ok) throw new Error('Base indisponible')
  return r.status === 204 ? null : await r.json()
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || ''
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  if (origins.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
  const response = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return response(405, { error: 'Méthode non autorisée' })
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const auth = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` } })
    if (!auth.ok) return response(401, { error: 'Session employé requise' })
    const user = await auth.json()
    if (typeof user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)) return response(401, { error: 'Session employé requise' })
    const input = await req.json()
    if (input.action === 'confirmer') {
      if (typeof input.token !== 'string' || !/^[0-9a-f]{64}$/.test(input.token)) return response(400, { error: 'Lien invalide' })
      const ok = await base('rpc/encheck_adresse_resume_confirmer', 'POST', { p_user: user.id, p_hash: await hash(input.token) })
      if (!ok) return response(400, { error: 'Lien expiré, déjà utilisé ou associé à un autre compte' })
      return response(200, { ok: true })
    }
    const employees = await base(`employees?select=id,user_id,enterprise_id&user_id=eq.${user.id}&is_active=eq.true&limit=2`)
    if (!Array.isArray(employees) || employees.length !== 1) return response(403, { error: 'Compte employé actif requis' })
    const employee = employees[0]
    const filtre = `employee_id=eq.${employee.id}&user_id=eq.${user.id}&enterprise_id=eq.${employee.enterprise_id}`
    if (input.action === 'statut') {
      const rows = await base(`encheck_adresse_resume?select=email,confirmed_at&${filtre}`)
      const adresse = rows?.[0]
      return response(200, { adresse: adresse?.email ? adresse : null })
    }
    if (input.action === 'supprimer') {
      await base(`encheck_adresse_resume?${filtre}`, 'PATCH', { email: '', confirmed_at: null, token_hash: null, expire_le: null })
      return response(200, { ok: true })
    }
    if (input.action !== 'demander') return response(400, { error: 'Action invalide' })
    const email = typeof input.email === 'string' ? input.email.trim() : ''
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /@[^@]*\.local$/i.test(email) || /@espace\.encheck\./i.test(email)) return response(400, { error: 'Adresse personnelle invalide' })
    if (!apiKey || !from) throw new Error('Courriel non configuré')
    const code = hex(crypto.getRandomValues(new Uint8Array(32)))
    const ok = await base('rpc/encheck_adresse_resume_demander', 'POST', { p_employee: employee.id, p_user: user.id, p_entreprise: employee.enterprise_id, p_email: email, p_hash: await hash(code) })
    if (!ok) return response(429, { error: 'Patientez dix minutes avant une nouvelle demande.' })
    const lien = `${app}/employee/informations#confirmer-adresse=${code}`
    const mail = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'content-type': 'application/json', 'api-key': apiKey }, body: JSON.stringify({ sender: { email: from, name: 'En-Check' }, to: [{ email }], subject: 'Confirmez votre adresse En-Check', htmlContent: courrielConfirmation(lien), textContent: `Pour confirmer votre adresse pour le résumé quotidien, connectez-vous d’abord avec votre compte employé, puis ouvrez ce lien dans le même navigateur : ${lien}\nCe lien expire dans 30 minutes et ne peut servir qu'une fois. Si vous n'avez pas demandé cette vérification, ignorez ce message.` }), signal: AbortSignal.timeout(12000) })
    if (!mail.ok) return response(502, { error: 'Le courriel n’a pas pu être confirmé comme envoyé. Réessayez plus tard.' })
    return response(200, { ok: true })
  } catch { return response(500, { error: 'Vérification indisponible' }) }
})
