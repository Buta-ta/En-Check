import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('installation du cron inactive et inaccessible aux rôles utilisateurs', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated;
      create schema cron; create schema net;
      create table public.encheck_parametres(cle text,valeur text);
      create table cron.job(job_id bigint, jobname text, active boolean);
      create function cron.schedule(n text,s text,c text) returns bigint language plpgsql as $$ begin insert into cron.job values (1,n,true); return 1; end $$;
      create function cron.alter_job(job_id bigint,active boolean) returns void language plpgsql as $$ begin update cron.job j set active=alter_job.active where j.job_id=alter_job.job_id; end $$;
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
      grant usage on schema public to anon,authenticated;`)
    await db.exec(await readFile('supabase/migrations/20261208000004_resume_quotidien_planification.sql', 'utf8'))
    const { rows } = await db.query(`select active from cron.job where jobname='encheck-resume-quotidien'`)
    assert.deepEqual(rows, [{ active: false }])
    await db.exec('set role authenticated')
    await assert.rejects(db.exec('select public.encheck_resume_quotidien_declencher()'))
  } finally { await db.close() }
})
