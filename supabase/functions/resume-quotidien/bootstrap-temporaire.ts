// Amorçage transitoire déployé en production. Il dépend de GitHub au premier
// appel de chaque instance ; l'empreinte épinglée interdit tout code modifié.
// À remplacer par un déploiement autonome avant activation générale.
import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
;(globalThis as any).__encheck_createClient = createClient
const secret = Deno.env.get('EMAIL_TRIGGER_SECRET') || ''
let chargement: Promise<(req: Request) => Promise<Response>> | undefined
async function charger() {
  const r = await fetch('https://api.github.com/repos/Buta-ta/En-Check/contents/supabase/functions/resume-quotidien/deploiement.js?ref=678c67afaf5efa0906ffbd97f57d45ff5004f833', { headers: { 'user-agent': 'En-Check-resume' }, signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error('Artefact indisponible')
  const json = await r.json()
  if (json.encoding !== 'base64' || typeof json.content !== 'string') throw new Error('Artefact invalide')
  const binary = atob(json.content.replace(/\s/g, ''))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  if (hash !== '63ff6193e6dbefd3a97b8cdc45cdab6145b38c4f3bbce039f8e416a5e140b617') throw new Error('Empreinte invalide')
  const code = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  await import('data:application/javascript,' + encodeURIComponent(code))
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
