import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
const modele = '30000000-0000-0000-0000-000000000001'
const affectation = '40000000-0000-0000-0000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table employees (id uuid primary key, enterprise_id uuid);
    create table work_schedules (id uuid primary key, enterprise_id uuid, name text, start_time time, is_default boolean);
    create table employee_schedules (id uuid primary key, employee_id uuid references employees on delete cascade, schedule_id uuid, use_custom_hours boolean, custom_start_time time, custom_end_time time);
    insert into employees values ('${emp}', '${ent}');
    insert into work_schedules values ('${modele}', '${ent}', 'Normal', '08:00', true);
    insert into employee_schedules values ('${affectation}', '${emp}', '${modele}', false, null, null);
  `)
  await db.exec(readFileSync('supabase/preparations/horaires/20261220130000_observation_horaires.sql', 'utf8'))
})
afterAll(async () => { await db.close() })
describe('journal d’observation des horaires', () => {
  it('capture l’état initial sans inventer une date de début historique', async () => {
    const { rows } = await db.query('select j.*, c.observation_depuis from encheck_horaire_journal j cross join encheck_horaire_journal_couverture c order by j.id')
    expect(rows).toHaveLength(2)
    expect(rows.every(r => r.operation === 'observe' && r.avant === null && +r.observe_le === +r.observation_depuis)).toBe(true)
    expect(rows.find(r => r.type_objet === 'affectation')).toMatchObject({ objet_id: affectation, enterprise_id: ent, employee_id: emp })
    expect(rows.find(r => r.type_objet === 'modele').apres.name).toBe('Normal')
  })
  it('journalise dans la transaction les anciennes et nouvelles valeurs, pour les deux tables', async () => {
    await db.query('update employee_schedules set use_custom_hours = true, schedule_id = null, custom_start_time = $1, custom_end_time = $2 where id = $3', ['09:00', '18:00', affectation])
    await db.query('update work_schedules set name = $1 where id = $2', ['Modifié', modele])
    const { rows } = await db.query("select * from encheck_horaire_journal where operation = 'update' order by id")
    expect(rows).toHaveLength(2)
    expect(rows[0].avant.schedule_id).toBe(modele)
    expect(rows[0].apres).toMatchObject({ schedule_id: null, use_custom_hours: true, custom_start_time: '09:00:00' })
    expect(rows[1].avant.name).toBe('Normal')
    expect(rows[1].apres.name).toBe('Modifié')
  })
  it('ne garde aucune trace d’une modification annulée', async () => {
    const before = (await db.query('select count(*)::int as n from encheck_horaire_journal')).rows[0].n
    await db.exec("begin; update work_schedules set name='À annuler'; rollback;")
    expect((await db.query('select count(*)::int as n from encheck_horaire_journal')).rows[0].n).toBe(before)
    expect((await db.query('select name from work_schedules')).rows[0].name).toBe('Modifié')
  })
  it('capture les suppressions même en cascade sans empêcher la suppression', async () => {
    await db.query('delete from employees where id=$1', [emp])
    const { rows } = await db.query("select * from encheck_horaire_journal where type_objet='affectation' and operation='delete'")
    expect(rows).toHaveLength(1)
    expect(rows[0].avant.id).toBe(affectation)
    expect(rows[0].apres).toBeNull()
  })
  it('ne donne aucun accès direct au journal aux clients authentifiés et anonymes', async () => {
    const { rows } = await db.query("select has_table_privilege('authenticated','public.encheck_horaire_journal','SELECT') as auth, has_table_privilege('anon','public.encheck_horaire_journal','SELECT') as anon, has_function_privilege('authenticated','public.encheck_journaliser_horaire()','EXECUTE') as trigger")
    expect(rows[0]).toEqual({ auth: false, anon: false, trigger: false })
  })
})
