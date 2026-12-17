import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const modele = '30000000-0000-0000-0000-000000000001'
const lie = '30000000-0000-0000-0000-000000000002'
let db
const lire = async (enterprise = ent, employee = emp, jour = '2026-12-21') =>
  (await db.query('select encheck_pause_ancienne_configuration_stricte($1,$2,$3) r', [enterprise, employee, jour])).rows[0].r

describe('lecture stricte de la configuration de pause ancienne', () => {
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated;
      create table enterprises(id uuid primary key,is_active boolean);
      create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
      create table employee_schedules(employee_id uuid primary key,is_active boolean,use_custom_hours boolean,
        custom_has_break boolean,custom_break_start time,custom_break_end time,schedule_id uuid);
      create table work_schedules(id uuid primary key,enterprise_id uuid,is_active boolean,is_default boolean,
        start_time time,end_time time,has_break boolean,break_start time,break_end time,
        valide_du date,valide_au date,created_at timestamptz);
      insert into enterprises values ('${ent}',true),('${autre}',true);
      insert into employees values ('${emp}','${ent}',true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261217165756_pause_ancienne_configuration_stricte.sql', 'utf8'))
  })
  beforeEach(async () => {
    await db.exec(`delete from employee_schedules; delete from work_schedules;
      insert into work_schedules(id,enterprise_id,is_active,is_default,start_time,end_time,has_break,break_start,break_end)
      values ('${modele}','${ent}',true,true,'08:00','17:00',true,'12:00','13:00');`)
  })
  afterAll(async () => { await db?.close() })

  it('lit la grille actuelle par défaut sans prétendre figer le passé', async () => {
    expect(await lire()).toMatchObject({ ok: true, etat: 'prevue', source: 'defaut', debut: '12:00', fin: '13:00', minutes: 60, portee: 'configuration_actuelle_non_historisee' })
  })
  it('privilégie une pause personnelle, y compris à cheval sur minuit', async () => {
    await db.query("insert into employee_schedules values ($1,true,true,true,'23:30','00:30',null)", [emp])
    expect(await lire()).toMatchObject({ etat: 'prevue', source: 'custom', minutes: 60 })
  })
  it('lit le modèle lié avant le modèle par défaut', async () => {
    await db.query("insert into work_schedules(id,enterprise_id,has_break,break_start,break_end) values ($1,$2,true,'14:00','14:30')", [lie, ent])
    await db.query('insert into employee_schedules(employee_id,is_active,schedule_id) values($1,true,$2)', [emp, lie])
    expect(await lire()).toMatchObject({ etat: 'prevue', source: 'liee', debut: '14:00', minutes: 30 })
  })
  it('applique le repli historique vers la grille par défaut quand la pause personnelle est désactivée', async () => {
    await db.query('insert into employee_schedules(employee_id,is_active,use_custom_hours,custom_has_break) values($1,true,true,false)', [emp])
    expect(await lire()).toMatchObject({ etat: 'prevue', source: 'defaut' })
    await db.query('update work_schedules set has_break=false where id=$1', [modele])
    expect(await lire()).toMatchObject({ etat: 'sans_pause', source: 'defaut' })
  })
  it('refuse les données incomplètes et modèles liés hors entreprise', async () => {
    await db.query("insert into employee_schedules(employee_id,is_active,use_custom_hours,custom_has_break,custom_break_start) values($1,true,true,true,'12:00')", [emp])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'pause_personnelle_incomplete' })
    await db.query('update employee_schedules set use_custom_hours=false,schedule_id=$2 where employee_id=$1', [emp, lie])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'modele_lie_invalide' })
    await db.query('insert into work_schedules(id,enterprise_id) values($1,$2)', [lie, autre])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'modele_lie_invalide' })
  })
  it('ne confond pas défaut absent, incomplet ou imprécis avec sans pause', async () => {
    await db.query("update work_schedules set valide_au='2026-12-20' where id=$1", [modele])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'modele_defaut_absent' })
    await db.query('update work_schedules set valide_au=null,break_end=null where id=$1', [modele])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'pause_defaut_incomplete' })
    await db.query("update work_schedules set break_end='12:00:30' where id=$1", [modele])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'creneau_imprecis' })
    await db.query("update work_schedules set break_end='12:00' where id=$1", [modele])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'creneau_imprecis' })
    await db.query("update work_schedules set break_end='24:00' where id=$1", [modele])
    expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'creneau_imprecis' })
  })
  it('refuse un périmètre différent et reste inaccessible aux rôles clients', async () => {
    expect(await lire(autre)).toEqual({ ok: false })
    const p = (await db.query("select has_function_privilege('anon','encheck_pause_ancienne_configuration_stricte(uuid,uuid,date)','execute') a, has_function_privilege('authenticated','encheck_pause_ancienne_configuration_stricte(uuid,uuid,date)','execute') b")).rows[0]
    expect(p).toEqual({ a: false, b: false })
  })
  it('retourne inconnu lorsqu’une lecture SQL échoue, jamais sans pause', async () => {
    await db.exec('alter table work_schedules rename to work_schedules_indisponible')
    try { expect(await lire()).toMatchObject({ etat: 'inconnu', raison: 'lecture_ancienne_erreur' }) }
    finally { await db.exec('alter table work_schedules_indisponible rename to work_schedules') }
  })
})
