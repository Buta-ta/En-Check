import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('confirmation unique, expirante, liée au compte et au rattachement ; accès direct interdit', async () => {
  const db = new PGlite()
  const e = '00000000-0000-4000-8000-000000000001', u = '00000000-0000-4000-8000-000000000002', ent = '00000000-0000-4000-8000-000000000003', autre = '00000000-0000-4000-8000-000000000004', h = 'a'.repeat(64)
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role; create table public.enterprises(id uuid primary key); create table public.employees(id uuid primary key, user_id uuid, enterprise_id uuid, is_active boolean); create function public.encheck_custom_role_id() returns uuid language sql as $$ select null::uuid $$; insert into public.enterprises values ('${ent}'); insert into public.employees values ('${e}','${u}','${ent}',true); grant usage on schema public to authenticated, anon, service_role;`)
    await db.exec(await readFile('supabase/migrations/20261207184841_adresse_resume.sql', 'utf8'))
    await db.exec('set role authenticated')
    await assert.rejects(db.exec('select * from public.encheck_adresse_resume'))
    await assert.rejects(db.exec(`select public.encheck_adresse_resume_confirmer('${u}','${h}')`))
    await db.exec('reset role')
    const demande = () => db.query(`select public.encheck_adresse_resume_demander('${e}','${u}','${ent}','a@exemple.test','${h}') as ok`)
    const confirme = (user = u) => db.query(`select public.encheck_adresse_resume_confirmer('${user}','${h}') as ok`)
    assert.equal((await demande()).rows[0].ok, true)
    assert.equal((await demande()).rows[0].ok, false)
    assert.equal((await confirme(autre)).rows[0].ok, false)
    assert.equal((await confirme()).rows[0].ok, true)
    assert.equal((await confirme()).rows[0].ok, false)
    await db.exec(`update public.encheck_adresse_resume set demande_le=now()-interval '11 minutes'`)
    assert.equal((await demande()).rows[0].ok, true)
    assert.equal((await db.query('select confirmed_at from public.encheck_adresse_resume')).rows[0].confirmed_at, null)
    await db.exec(`update public.encheck_adresse_resume set expire_le=now()-interval '1 second'`)
    assert.equal((await confirme()).rows[0].ok, false)
    await db.exec(`update public.encheck_adresse_resume set expire_le=now()+interval '1 minute'; update public.employees set user_id='${autre}'`)
    assert.equal((await confirme()).rows[0].ok, false)
  } finally { await db.close() }
})
