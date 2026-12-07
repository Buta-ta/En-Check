import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('la file est unique par destinataire et ne reprend pas une ligne déjà réclamée', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create function public.encheck_custom_role_id() returns uuid language sql as $$ select null::uuid $$;
      create table public.enterprises(id uuid primary key);
      insert into public.enterprises values ('00000000-0000-4000-8000-000000000001');
      grant usage on schema public to service_role, authenticated;`)
    await db.exec(await readFile('supabase/migrations/20261207213746_resume_quotidien_file.sql', 'utf8'))
    await db.exec(await readFile('supabase/migrations/20261207213802_resume_quotidien_capacite.sql', 'utf8'))
    const politiques = await db.query("select count(*)::int as nombre from pg_policy where polrelid = 'public.encheck_resume_quotidien_file'::regclass and not polpermissive and polname in ('encheck_custom_read','encheck_custom_create','encheck_custom_update','encheck_custom_delete')")
    assert.equal(politiques.rows[0].nombre, 4)
    await db.exec(`set role service_role;
      insert into public.encheck_resume_quotidien_file(enterprise_id,jour_local,destinataire_type,destinataire_id)
      values ('00000000-0000-4000-8000-000000000001','2026-01-01','employe','00000000-0000-4000-8000-000000000002')`)
    await assert.rejects(db.exec(`insert into public.encheck_resume_quotidien_file(enterprise_id,jour_local,destinataire_type,destinataire_id)
      values ('00000000-0000-4000-8000-000000000001','2026-01-01','employe','00000000-0000-4000-8000-000000000002')`))
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_reclamer(1)')).rows.length, 1)
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_reclamer(1)')).rows.length, 0)
    await assert.rejects(db.exec('select * from public.encheck_resume_quotidien_reclamer(11)'))
    await db.exec('reset role; set role authenticated')
    await assert.rejects(db.exec('select * from public.encheck_resume_quotidien_file'))
    await assert.rejects(db.exec('select * from public.encheck_resume_quotidien_reclamer(1)'))
  } finally { await db.close() }
})


test('plafond global de 100 réservations sur 24 h et abandon des tâches périmées', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create function public.encheck_custom_role_id() returns uuid language sql as $$ select null::uuid $$; create table public.enterprises(id uuid primary key); insert into public.enterprises values ('00000000-0000-4000-8000-000000000001'); grant usage on schema public to service_role;`)
    await db.exec(await readFile('supabase/migrations/20261207213746_resume_quotidien_file.sql', 'utf8'))
    await db.exec(await readFile('supabase/migrations/20261207213802_resume_quotidien_capacite.sql', 'utf8'))
    await db.exec(`insert into public.encheck_resume_quotidien_file (enterprise_id,jour_local,destinataire_type,destinataire_id,statut,reclame_le) select '00000000-0000-4000-8000-000000000001','2026-01-01','employe',md5(n::text)::uuid,'accepte',now() from generate_series(1,99) n; insert into public.encheck_resume_quotidien_file (enterprise_id,jour_local,destinataire_type,destinataire_id) select '00000000-0000-4000-8000-000000000001','2026-01-01','employe',md5(n::text)::uuid from generate_series(100,102) n;`)
    await db.exec('set role service_role')
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_reclamer(10)')).rows.length, 1)
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_reclamer(10)')).rows.length, 0)
    await db.exec("reset role; update public.encheck_resume_quotidien_file set cree_le=now()-interval '61 minutes' where statut='attente'; set role service_role")
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_reclamer(10)')).rows.length, 0)
    assert.equal((await db.query("select count(*)::int as n from public.encheck_resume_quotidien_file where statut='annule'")).rows[0].n, 2)
  } finally { await db.close() }
})
