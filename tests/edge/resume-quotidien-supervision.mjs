import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('déclencheur journalise la requête sans exposer son secret', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema net; create table public.encheck_parametres(cle text,valeur text);
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 123::bigint$$;
      insert into public.encheck_parametres values ('email_url_fonction','https://exemple.supabase.co/functions/v1/send-email'),('email_secret',repeat('a',32));`)
    await db.exec(await readFile('supabase/migrations/20261207215450_resume_quotidien_supervision.sql', 'utf8'))
    await db.exec('select public.encheck_resume_quotidien_declencher()')
    const { rows } = await db.query('select demande_net_id from public.encheck_resume_quotidien_execution')
    assert.deepEqual(rows, [{ demande_net_id: 123 }])
    const droits = await db.query(`select has_table_privilege('authenticated','public.encheck_resume_quotidien_execution','select') as auth, has_table_privilege('service_role','public.encheck_resume_quotidien_execution','select') as service`)
    assert.deepEqual(droits.rows, [{ auth: false, service: true }])
    await db.exec("update public.encheck_resume_quotidien_execution set lance_le=now()-interval '8 days'; select public.encheck_resume_quotidien_declencher()")
    assert.equal((await db.query('select count(*)::int as n from public.encheck_resume_quotidien_execution')).rows[0].n, 1)
  } finally { await db.close() }
})
