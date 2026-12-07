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
      create table cron.job(jobid bigint, jobname text, active boolean);
      create function cron.schedule(n text,s text,c text) returns bigint language plpgsql as $$ begin insert into cron.job values (1,n,true); return 1; end $$;
      create function cron.alter_job(job_id bigint,active boolean) returns void language plpgsql as $$ begin update cron.job j set active=alter_job.active where j.jobid=alter_job.job_id; end $$;
      create table net.requests(url text, headers jsonb, timeout_milliseconds integer);
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$ begin insert into net.requests values (url,headers,timeout_milliseconds); return 1; end $$;
      grant usage on schema public to anon,authenticated;`)
    await db.exec(await readFile('supabase/migrations/20261207214121_resume_quotidien_planification.sql', 'utf8'))
    const { rows } = await db.query(`select active from cron.job where jobname='encheck-resume-quotidien'`)
    assert.deepEqual(rows, [{ active: false }])
    await db.exec(`insert into public.encheck_parametres values ('email_url_fonction','https://exemple.supabase.co/functions/v1/send-email'),('email_secret',repeat('a',32)); select public.encheck_resume_quotidien_declencher();`)
    const appels = await db.query('select url,timeout_milliseconds from net.requests')
    assert.deepEqual(appels.rows, [{ url: 'https://exemple.supabase.co/functions/v1/resume-quotidien', timeout_milliseconds: 60000 }])
    await db.exec(`update public.encheck_parametres set valeur='https://exempleXsupabaseXco/functions/v1/send-email' where cle='email_url_fonction'; select public.encheck_resume_quotidien_declencher()`)
    assert.equal((await db.query('select count(*)::int as n from net.requests')).rows[0].n, 1)
    await db.exec('set role authenticated')
    await assert.rejects(db.exec('select public.encheck_resume_quotidien_declencher()'))
  } finally { await db.close() }
})
