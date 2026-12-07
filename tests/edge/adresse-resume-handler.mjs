import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { webcrypto } from 'node:crypto'

test('handler : authentification, périmètre et émission du lien sans secret exposé', async () => {
  let handler; const appels = []; const user = '00000000-0000-4000-8000-000000000002'; const employee = '00000000-0000-4000-8000-000000000001'; const enterprise = '00000000-0000-4000-8000-000000000003'
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service-secret', BREVO_API_KEY: 'brevo-secret', MAIL_FROM: 'contact@example.test' }
  const fetch = async (url, options = {}) => {
    appels.push({ url, options })
    if (url.endsWith('/auth/v1/user')) return options.headers.authorization === 'Bearer valide' ? Response.json({ id: user }) : new Response('', { status: 401 })
    if (url.includes('/rest/v1/employees?')) return Response.json([{ id: employee, user_id: user, enterprise_id: enterprise }])
    if (url.endsWith('/rpc/encheck_adresse_resume_demander')) return Response.json(true)
    if (url.includes('/encheck_adresse_resume?')) return options.method === 'PATCH' ? new Response(null, { status: 204 }) : Response.json([])
    if (url.endsWith('/rpc/encheck_adresse_resume_confirmer')) return Response.json(false)
    if (url === 'https://api.brevo.com/v3/smtp/email') return Response.json({ messageId: 'ok' })
    throw Error('requête inattendue')
  }
  const js = await build({ entryPoints: ['supabase/functions/adresse-resume/index.ts'], bundle: true, write: false, format: 'iife', platform: 'neutral' })
  runInNewContext(js.outputFiles[0].text, { Deno: { env: { get: (k) => env[k] }, serve: (fn) => { handler = fn } }, fetch, Response, Request, URL, TextEncoder, Uint8Array, crypto: webcrypto, AbortSignal, console })
  const request = (body, bearer = 'valide') => new Request('https://example.test', { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  assert.equal((await handler(request({ action: 'demander', email: 'alice@example.test' }, 'invalide'))).status, 401)
  assert.equal(appels.some((a) => a.url.includes('/rest/v1/')), false)
  assert.equal((await handler(request({ action: 'demander', email: 'bad@exemple.local' }))).status, 400)
  assert.equal((await handler(request({ action: 'demander', email: 'alice@example.test' }))).status, 200)
  const rpc = appels.find((a) => a.url.endsWith('/rpc/encheck_adresse_resume_demander'))
  const payload = JSON.parse(rpc.options.body)
  assert.equal(payload.p_user, user); assert.equal(payload.p_employee, employee); assert.equal(payload.p_entreprise, enterprise); assert.match(payload.p_hash, /^[a-f0-9]{64}$/)
  const email = JSON.parse(appels.find((a) => a.url === 'https://api.brevo.com/v3/smtp/email').options.body)
  assert.match(email.htmlContent, /CONFIRMER MON ADRESSE/)
  assert.match(email.htmlContent, /border-bottom:4px double/)
  const code = email.textContent.match(/#confirmer-adresse=([a-f0-9]{64})/)[1]
  assert.notEqual(payload.p_hash, code)
  assert.ok(email.htmlContent.includes('#confirmer-adresse=' + code))
  assert.equal((await handler(request({ action: 'confirmer', token: code }))).status, 400)
})
