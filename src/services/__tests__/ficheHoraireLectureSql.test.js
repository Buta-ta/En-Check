import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001'
const other = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const empOther = '20000000-0000-0000-0000-000000000002'
const admin = '30000000-0000-0000-0000-000000000001'
let db
const migration = readFileSync('supabase/migrations/20261215212551_fiche_horaire_lecture.sql', 'utf8')
async function context(cle, valeur) { await db.query("select set_config($1, $2, false)", [cle, valeur]) }
async function lire(e = ent, p = emp) { return (await db.query('select public.encheck_fiche_horaire_lire($1,$2) as data', [e, p])).rows[0].data }
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table enterprises(id uuid primary key, module_planning boolean);
    create table employees(id uuid primary key, enterprise_id uuid);
    create table work_schedules(id uuid primary key, enterprise_id uuid, name text, start_time time, end_time time, work_days int[], has_break boolean, break_start time, break_end time, is_active boolean, is_default boolean, valide_du date, valide_au date);
    create table employee_schedules(employee_id uuid, schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time time, custom_end_time time, custom_work_days int[], custom_has_break boolean, custom_break_start time, custom_break_end time);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.actor', true),'')::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.session', true) = 'yes' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select nullif(current_setting('test.mfa', true), '') = 'yes' $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p = '${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.custom', true) = 'yes' then '${admin}'::uuid else null end $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select current_setting('test.permission', true) = 'yes' and m = 'planning' and a = 'read' and e = '${ent}'::uuid $$;
    insert into enterprises values ('${ent}', true), ('${other}', true);
    insert into employees values ('${emp}', '${ent}'), ('${empOther}', '${other}');
    insert into work_schedules(id,enterprise_id,name,start_time,end_time,work_days,has_break,is_active,is_default) values
      ('40000000-0000-0000-0000-000000000001','${ent}','Équipe','08:00','16:00',array[1,2],false,true,true),
      ('40000000-0000-0000-0000-000000000002','${other}','Secret','09:00','17:00',array[1,2],false,true,true);
  `)
  await db.exec(migration)
  await context('test.actor', admin); await context('test.session', 'yes'); await context('test.mfa', 'yes')
})
afterAll(async () => { await db.close() })
describe('RPC de lecture du planning de la fiche', () => {
  it('ne retourne que les modèles de la bonne entreprise', async () => {
    const result = await lire()
    expect(result.enabled).toBe(true)
    expect(result.models.map(x => x.name)).toEqual(['Équipe'])
    expect(result.assignments).toEqual([])
  })
  it('refuse le salarié ou l’entreprise hors périmètre', async () => {
    await expect(lire(ent, empOther)).rejects.toThrow()
    await expect(lire(other, empOther)).rejects.toThrow()
  })
  it('respecte la session, le MFA et les droits Planning des rôles personnalisés', async () => {
    await context('test.mfa', 'no'); await expect(lire()).rejects.toThrow(); await context('test.mfa', 'yes')
    await context('test.session', 'no'); await expect(lire()).rejects.toThrow(); await context('test.session', 'yes')
    await context('test.custom', 'yes'); await context('test.permission', 'no'); await expect(lire()).rejects.toThrow()
    await context('test.permission', 'yes'); expect((await lire()).enabled).toBe(true)
    await context('test.custom', 'no')
  })
  it('ne retourne rien quand le module planning est désactivé', async () => {
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    expect(await lire()).toEqual({ enabled: false })
    await db.query('update enterprises set module_planning=true where id=$1', [ent])
  })
  it('fonctionne depuis une session authentifiée sans ouvrir les tables', async () => {
    await db.exec('set role authenticated')
    try {
      expect((await lire()).models.map(x => x.name)).toEqual(['Équipe'])
      await expect(db.query('select * from employee_schedules')).rejects.toThrow()
    } finally { await db.exec('reset role') }
  })
  it('refuse un MFA indéterminé', async () => {
    await context('test.mfa', '')
    await expect(lire()).rejects.toThrow()
    await context('test.mfa', 'yes')
  })
  it('accorde la RPC à authenticated, pas à anon', async () => {
    const r = await db.query("select has_function_privilege('authenticated','public.encheck_fiche_horaire_lire(uuid,uuid)','EXECUTE') as auth, has_function_privilege('anon','public.encheck_fiche_horaire_lire(uuid,uuid)','EXECUTE') as anon")
    expect(r.rows[0]).toEqual({ auth: true, anon: false })
  })
})
