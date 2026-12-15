import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

// net et cron sont simulés : ce test ne prouve pas les permissions Supabase.
let db
const sain = async () => (await db.query('select public.encheck_heures_execution_saine() as ok')).rows[0].ok
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema net; create schema cron;
    create table net._http_response(id bigint primary key, status_code integer, timed_out boolean, error_msg text, content text);
    create table public.encheck_parametres(cle text, valeur text);
    create table cron.job(jobid bigint, jobname text, active boolean);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 17::bigint $$;
    create function cron.schedule(text,text,text) returns bigint language sql as $$ insert into cron.job values(1,$1,true) returning jobid $$;
    create function cron.alter_job(bigint, active boolean) returns void language sql as $$ update cron.job set active=$2 where jobid=$1 $$;
  `)
  await db.exec(readFileSync('docs/diagnostics/brouillons/notifications_heures_planification.sql', 'utf8'))
})
afterAll(async () => { await db?.close() })

describe('supervision HTTP des notifications — brouillon isolé', () => {
  it('le cron est inactif et sans appel connu la santé est fermée', async () => {
    expect((await db.query('select active from cron.job')).rows).toEqual([{ active: false }])
    expect(await sain()).toBe(false)
  })
  it('configuration absente, réponse en attente, erreur et expiration ne sont pas des succès', async () => {
    await db.exec('select public.encheck_heures_declencher()')
    expect(await sain()).toBe(false)
    await db.exec(`insert into public.encheck_parametres values
      ('notifications_heures_url','https://example123.supabase.co/functions/v1/notifications-heures'),
      ('notifications_heures_secret',repeat('a',40)); select public.encheck_heures_declencher();`)
    expect(await sain()).toBe(false)
    await db.exec("insert into net._http_response values (17,503,false,null,null)")
    expect(await sain()).toBe(false)
    await db.exec("update net._http_response set status_code=200,timed_out=true")
    expect(await sain()).toBe(false)
    await db.exec("update net._http_response set timed_out=false,error_msg='erreur'")
    expect(await sain()).toBe(false)
    await db.exec(`update net._http_response set error_msg=null,content='{"ok":true,"traites":2,"echecs":0}'`)
    expect(await sain()).toBe(true)
    // Une autre entreprise peut échouer sans invalider celle dont la file est saine.
    await db.exec(`update net._http_response set status_code=503,content='{"ok":false,"traites":2,"echecs":1}'`)
    expect(await sain()).toBe(true)
    for (const contenu of ['not json', '{"ok":false,"error":"panne"}', '{"ok":true,"traites":2,"echecs":1}']) {
      await db.query('update net._http_response set content=$1', [contenu])
      expect(await sain()).toBe(false)
    }
    await db.exec(`update net._http_response set status_code=200,content='{"ok":true,"traites":2,"echecs":0}'`)
    await db.exec("update public.encheck_notifications_heures_execution set lance_le=now()-interval '4 minutes'")
    expect(await sain()).toBe(false)
  })
  it('un nouvel échec de configuration ferme aussitôt la santé et aucune donnée sensible nest journalisée', async () => {
    await db.exec('select public.encheck_heures_declencher()')
    expect(await sain()).toBe(true)
    await db.exec("delete from public.encheck_parametres where cle='notifications_heures_secret'; select public.encheck_heures_declencher()")
    expect(await sain()).toBe(false)
    const cols = (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='encheck_notifications_heures_execution' order by ordinal_position")).rows.map((r) => r.column_name)
    expect(cols).toEqual(['id', 'demande_net_id', 'lance_le'])
    expect((await db.query("select has_table_privilege('authenticated','public.encheck_notifications_heures_execution','select') as ok")).rows[0].ok).toBe(false)
    expect((await db.query("select has_function_privilege('anon','public.encheck_heures_declencher()','execute') as ok")).rows[0].ok).toBe(false)
  })
})
