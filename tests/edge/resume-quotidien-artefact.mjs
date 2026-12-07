import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

test('artefact et empreinte du chargeur correspondent', async () => {
  const code = await readFile('supabase/functions/resume-quotidien/deploiement.js')
  const bootstrap = await readFile('supabase/functions/resume-quotidien/bootstrap-temporaire.ts', 'utf8')
  const hash = createHash('sha256').update(code).digest('hex')
  assert.match(bootstrap, new RegExp(hash))
  assert.match(code.toString(), /globalThis\.__encheck_handler=/)
  assert.doesNotMatch(code.toString(), /https:\/\/api\.github\.com/)
})

test('artefact inaccessible aux rôles utilisateurs et lisible par le service', async () => {
  const db = new PGlite()
  try {
    await db.exec('create role anon; create role authenticated; create role service_role;')
    await db.exec(await readFile('supabase/migrations/20261207215104_resume_quotidien_artefact_prive.sql', 'utf8'))
    await db.exec(await readFile('supabase/migrations/20261207215147_resume_quotidien_artefact_politiques.sql', 'utf8'))
    const { rows } = await db.query(`select has_table_privilege('authenticated','public.encheck_resume_quotidien_artefact','select') as auth, has_table_privilege('service_role','public.encheck_resume_quotidien_artefact','select') as service, has_table_privilege('service_role','public.encheck_resume_quotidien_artefact','insert') as ecriture`)
    assert.deepEqual(rows, [{ auth: false, service: true, ecriture: false }])
  } finally { await db.close() }
})
