// Amorçage déployé en production. L'artefact est stocké en base privée et
// vérifié avant exécution. L'installation doit être coordonnée avec l'empreinte.
import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
;(globalThis as any).__encheck_createClient = createClient
const secret = Deno.env.get('EMAIL_TRIGGER_SECRET') || ''
const hashAttendu = '63ff6193e6dbefd3a97b8cdc45cdab6145b38c4f3bbce039f8e416a5e140b617'
const client = createClient(Deno.env.get('SUPABASE_URL') || '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false } })
let chargement: Promise<(req: Request) => Promise<Response>> | undefined
async function charger() {
  const { data, error } = await client.from('encheck_resume_quotidien_artefact').select('code').eq('sha256', hashAttendu).maybeSingle()
  if (error || typeof data?.code !== 'string') throw new Error('Artefact indisponible')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.code))
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  if (hash !== hashAttendu) throw new Error('Empreinte invalide')
  await import('data:application/javascript,' + encodeURIComponent(data.code))
  const handler = (globalThis as any).__encheck_handler
  if (typeof handler !== 'function') throw new Error('Handler indisponible')
  return handler
}
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const supplied = req.headers.get('x-email-secret') || ''
  if (secret.length < 32 || secret.length !== supplied.length) return new Response('Unauthorized', { status: 401 })
  let diff = 0
  for (let i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ supplied.charCodeAt(i)
  if (diff) return new Response('Unauthorized', { status: 401 })
  try {
    chargement ||= charger()
    const handler = await chargement
    return await handler(req)
  } catch {
    chargement = undefined
    return Response.json({ ok: false, error: 'Traitement indisponible' }, { status: 503 })
  }
})
