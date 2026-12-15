import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db
const ent = '10000000-0000-0000-0000-000000000001'
const other = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const admin = '30000000-0000-0000-0000-000000000001'
const manager = '30000000-0000-0000-0000-000000000002'
const roleReadOnly = '30000000-0000-0000-0000-000000000003'
const migration = readFileSync('supabase/migrations/20261215133432_fiche_rh_confidentielle.sql', 'utf8')
const correction = readFileSync('supabase/migrations/20261215145916_fiche_rh_acces_et_protection.sql', 'utf8')
async function actor(id) { await db.query("select set_config('test.actor', $1, false)", [id]) }

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.enterprises(id uuid primary key);
    create table public.employees(id uuid primary key, enterprise_id uuid references enterprises);
    create table public.admins(id uuid primary key, role text, is_active boolean);
    create table public.employee_hr_document_folders(id uuid default gen_random_uuid(), enterprise_id uuid, name text, legacy_category text, unique(enterprise_id,name));
    create function public.current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.actor', true),'')::uuid $$;
    create function public.admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p = '${ent}'::uuid $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select case when public.current_admin_id()='${roleReadOnly}' then '${roleReadOnly}'::uuid else null end $$;
    create function public.encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select a = 'read' $$;
    insert into public.enterprises values ('${ent}'), ('${other}');
    insert into public.employees values ('${emp}', '${ent}');
    insert into public.admins values ('${admin}','admin',true), ('${manager}','manager',true), ('${roleReadOnly}','admin',true);
  `)
  await db.exec(migration)
  await db.exec(correction)
})
afterAll(async () => { await db.close() })

describe('migration des compléments RH', () => {
  it('crée les dossiers du coffre pour les entreprises présentes et futures', async () => {
    const { rows } = await db.query('select name from employee_hr_document_folders where enterprise_id=$1 order by name', [ent])
    expect(rows.map(r => r.name)).toEqual(['Permis de conduire', 'Permis de travail', 'Visa'])
    const fresh = '10000000-0000-0000-0000-000000000003'
    await db.query('insert into enterprises values ($1)', [fresh])
    expect((await db.query('select count(*)::int as n from employee_hr_document_folders where enterprise_id=$1', [fresh])).rows[0].n).toBe(3)
  })
  it('autorise la lecture et la sauvegarde à un administrateur de la bonne entreprise', async () => {
    await actor(admin)
    await db.query('select encheck_hr_profile_save($1,$2,$3::jsonb)', [ent, emp, JSON.stringify({ handicap: 'oui', langues: [{ nom: 'Fon' }] })])
    const { rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])
    expect(rows[0].result.profile.handicap).toBe('oui')
    expect(rows[0].result.can_write).toBe(true)
  })
  it('permet au manager autorisé de gérer les champs RH sans exposer ni écraser le handicap', async () => {
    await actor(manager)
    let { rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])
    expect(rows[0].result.can_read).toBe(true)
    expect(rows[0].result.can_write).toBe(true)
    expect(rows[0].result.can_read_sensitive).toBe(false)
    expect(rows[0].result.profile).not.toHaveProperty('handicap')
    await db.query('select encheck_hr_profile_save($1,$2,$3::jsonb)', [ent, emp, JSON.stringify({ handicap: 'non', langues: [{ nom: 'Yoruba' }] })])
    await actor(admin)
    ;({ rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp]))
    expect(rows[0].result.profile.handicap).toBe('oui')
    expect(rows[0].result.profile.langues[0].nom).toBe('Yoruba')
  })
  it('conserve les situations multiples et les précisions en JSON sans migration supplémentaire', async () => {
    await actor(manager)
    const profil = { situations_professionnelles: ['etudiant', 'salarie'], modalite_travail: 'autre', modalite_travail_autre: 'Horaires variables', contrat_autre_precision: 'Convention de mission' }
    await db.query('select encheck_hr_profile_save($1,$2,$3::jsonb)', [ent, emp, JSON.stringify(profil)])
    const { rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])
    expect(rows[0].result.profile).toMatchObject(profil)
    await actor(admin)
    expect((await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])).rows[0].result.profile.handicap).toBe('oui')
  })
  it('refuse une autre entreprise et l’écriture à un rôle en lecture seule', async () => {
    await actor(admin)
    expect((await db.query('select encheck_hr_profile_read($1,$2) as result', [other, emp])).rows[0].result.can_read).toBe(false)
    await expect(db.query('select encheck_hr_profile_save($1,$2,$3::jsonb)', [other, emp, '{}'])).rejects.toThrow()
    await actor(roleReadOnly)
    const { rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])
    expect(rows[0].result.can_read).toBe(true)
    expect(rows[0].result.can_write).toBe(false)
    expect((await db.query('select encheck_hr_vault_actor($1) as actor', [ent])).rows[0].actor).toBe(roleReadOnly)
    await expect(db.query('select encheck_hr_profile_save($1,$2,$3::jsonb)', [ent, emp, '{}'])).rejects.toThrow()
  })
  it('autorise la RPC sans ouvrir la table, y compris sous le rôle authentifié', async () => {
    await actor(admin)
    await db.exec('set role authenticated')
    try {
      const { rows } = await db.query('select encheck_hr_profile_read($1,$2) as result', [ent, emp])
      expect(rows[0].result.profile.handicap).toBe('oui')
    } finally { await db.exec('reset role') }
  })
  it('installe les quatre barrières attendues par la garde des rôles personnalisés', async () => {
    const { rows } = await db.query("select count(*)::int as n from pg_policy where polrelid = 'public.employee_hr_profile_private'::regclass and not polpermissive and polname in ('encheck_custom_read','encheck_custom_create','encheck_custom_update','encheck_custom_delete')")
    expect(rows[0].n).toBe(4)
  })
  it('interdit l’accès direct à la table privée pour les clients authentifiés', async () => {
    await db.exec('set role authenticated')
    try { await expect(db.query('select * from public.employee_hr_profile_private')).rejects.toThrow() }
    finally { await db.exec('reset role') }
  })
})
