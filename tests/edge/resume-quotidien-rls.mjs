import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('activation isolée par entreprise, session, MFA et rôle', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.enterprises (id uuid primary key);
      create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.session',true),'')='oui' $$;
      create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.mfa',true),'')='oui' $$;
      create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select nullif(current_setting('test.role',true),'')::uuid $$;
      create function public.admin_has_access_to_enterprise(id uuid) returns boolean language sql stable as $$ select id::text=coalesce(current_setting('test.enterprise',true),'') $$;
      insert into public.enterprises values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
      grant usage on schema public to authenticated, anon;
    `)
    await db.exec(await readFile('supabase/migrations/20261207184829_resume_quotidien_parametres.sql', 'utf8'))
    const politiques = await db.query("select count(*)::int as nombre from pg_policy where polrelid = 'public.encheck_resume_quotidien_config'::regclass and not polpermissive and polname in ('encheck_custom_read','encheck_custom_create','encheck_custom_update','encheck_custom_delete')")
    assert.equal(politiques.rows[0].nombre, 4)
    await db.exec(`set role authenticated; set test.session='oui'; set test.mfa='oui'; set test.enterprise='00000000-0000-4000-8000-000000000001';`)
    // L'upsert générique modifie également enterprise_id, interdit même
    // lorsque la ligne n'existe pas encore.
    await assert.rejects(db.exec(`insert into public.encheck_resume_quotidien_config(enterprise_id,resume_quotidien_actif) values ('00000000-0000-4000-8000-000000000001',true) on conflict(enterprise_id) do update set enterprise_id=excluded.enterprise_id,resume_quotidien_actif=excluded.resume_quotidien_actif`))
    await db.exec(`insert into public.encheck_resume_quotidien_config(enterprise_id,resume_quotidien_actif) values ('00000000-0000-4000-8000-000000000001',true)`)
    await db.exec(`update public.encheck_resume_quotidien_config set resume_quotidien_actif=false where enterprise_id='00000000-0000-4000-8000-000000000001'`)
    assert.equal((await db.query('select resume_quotidien_actif from public.encheck_resume_quotidien_config')).rows[0].resume_quotidien_actif, false)
    await assert.rejects(db.exec(`insert into public.encheck_resume_quotidien_config(enterprise_id,resume_quotidien_actif) values ('00000000-0000-4000-8000-000000000002',true)`))
    await assert.rejects(db.exec(`update public.encheck_resume_quotidien_config set modifie_le='2000-01-01'`))
    await db.exec(`set test.mfa='non'`)
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_config')).rows.length, 0)
    await db.exec(`set test.mfa='oui'; set test.role='00000000-0000-4000-8000-000000000003'`)
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_config')).rows.length, 0)
    await db.exec(`set test.role=''; set test.session='non'`)
    assert.equal((await db.query('select * from public.encheck_resume_quotidien_config')).rows.length, 0)
    await db.exec('reset role; set role anon')
    await assert.rejects(db.exec('select * from public.encheck_resume_quotidien_config'))
  } finally { await db.close() }
})
