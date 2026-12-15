import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const empSansHoraire = '20000000-0000-0000-0000-000000000002'
const modele = '30000000-0000-0000-0000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid primary key, enterprise_id uuid);
    create table employee_schedules(id uuid primary key, employee_id uuid references employees on delete cascade, schedule_id uuid);
    create table work_schedules(id uuid primary key, enterprise_id uuid, name text);
    insert into employees values ('${emp}','${ent}'),('${empSansHoraire}','${ent}');
    insert into employee_schedules values ('40000000-0000-0000-0000-000000000001','${emp}','${modele}');
    insert into work_schedules values ('${modele}','${ent}','Normal');`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261220140000_horaires_versions_fondation.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220180000_horaires_garde_anciennes_ecritures.sql', 'utf8'))
})
afterAll(async () => { await db.close() })
describe('garde préparatoire des anciens écrivains', () => {
  it('reste désactivée au déploiement préparatoire', async () => {
    const rows = (await db.query("select tgname,tgenabled from pg_trigger where tgname like 'encheck_garde_%' order by tgname")).rows
    expect(rows).toHaveLength(3)
    expect(rows.every(r => r.tgenabled === 'D')).toBe(true)
    await db.query("update work_schedules set name='Préparation' where id=$1", [modele])
  })
  it('une fois explicitement activée refuse toute modification, y compris par cascade ou truncate', async () => {
    await db.exec(`alter table employee_schedules enable trigger encheck_garde_anciennes_affectations;
      alter table work_schedules enable trigger encheck_garde_anciens_modeles;
      alter table employees enable trigger encheck_garde_transfert_horaires;`)
    await expect(db.query('update employee_schedules set schedule_id=null where employee_id=$1',[emp])).rejects.toThrow('parcours historisé')
    await expect(db.query('delete from employee_schedules where employee_id=$1',[emp])).rejects.toThrow('parcours historisé')
    await expect(db.query("insert into employee_schedules(id,employee_id) values ('40000000-0000-0000-0000-000000000002',$1)",[empSansHoraire])).rejects.toThrow('parcours historisé')
    await expect(db.query('update work_schedules set name=$1 where id=$2',['Nouveau',modele])).rejects.toThrow('parcours historisé')
    await expect(db.exec('truncate work_schedules')).rejects.toThrow('parcours historisé')
    await expect(db.query('delete from employees where id=$1',[emp])).rejects.toThrow('parcours historisé')
    expect((await db.query('select name from work_schedules where id=$1',[modele])).rows[0].name).toBe('Préparation')
  })
  it('empêche le déplacement silencieux d’une personne porteuse d’horaires', async () => {
    await expect(db.query('update employees set enterprise_id=$1 where id=$2',[autre,emp])).rejects.toThrow('transfert')
    await db.query('update employees set enterprise_id=$1 where id=$2',[autre,empSansHoraire])
    expect((await db.query('select enterprise_id from employees where id=$1',[empSansHoraire])).rows[0].enterprise_id).toBe(autre)
  })
  it('ne fournit pas d’échappatoire callable par les rôles clients', async () => {
    const { rows } = await db.query("select has_function_privilege('authenticated','public.encheck_horaires_ancienne_ecriture_interdite()','EXECUTE') as auth, has_function_privilege('anon','public.encheck_horaires_transfert_interdit()','EXECUTE') as anon")
    expect(rows[0]).toEqual({auth:false,anon:false})
  })
})
