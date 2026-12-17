import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001', autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001', autreEmp = '20000000-0000-0000-0000-000000000002'
const modele = '40000000-0000-0000-0000-000000000001', autreModele = '40000000-0000-0000-0000-000000000002'
let db
const ctx = async (k, v) => db.query('select set_config($1,$2,false)', [k, v])
const affecter = async (e=ent, p=emp, mode='modele', m=modele, details={}) => db.query('select encheck_fiche_planning_affecter($1,$2,$3,$4,$5)', [e,p,mode,m,details])
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,module_planning boolean);
    create table employees(id uuid primary key,enterprise_id uuid);
    create table work_schedules(id uuid primary key default gen_random_uuid(),enterprise_id uuid,name text,start_time time,end_time time,has_break boolean,break_start time,break_end time,work_days int[],late_tolerance_minutes int,is_default boolean,is_active boolean,valide_du date,valide_au date);
    create table employee_schedules(id uuid default gen_random_uuid(),employee_id uuid unique,schedule_id uuid,is_active boolean,use_custom_hours boolean,custom_start_time time,custom_end_time time,custom_has_break boolean,custom_break_start time,custom_break_end time,custom_work_days int[],custom_color text,custom_day_colors jsonb,updated_at timestamptz);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.session',true)='yes' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select current_setting('test.mfa',true)='yes' $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p='${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.custom',true)='yes' then '${emp}'::uuid else null end $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select m='planning' and position(a in current_setting('test.permissions',true))>0 $$;
    insert into enterprises values ('${ent}',true),('${autre}',true);
    insert into employees values ('${emp}','${ent}'),('${autreEmp}','${autre}');
    insert into work_schedules(id,enterprise_id,name,start_time,end_time,has_break,work_days,is_default,is_active) values ('${modele}','${ent}','Général','08:00','17:00',false,array[1,2],true,true),('${autreModele}','${autre}','Autre','08:00','17:00',false,array[1],true,true);`)
  await db.exec(readFileSync('supabase/migrations/20261215234304_fiche_planning_modales.sql','utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await ctx('test.actor', emp); await ctx('test.session','yes'); await ctx('test.mfa','yes'); await ctx('test.custom','yes'); await ctx('test.permissions','read create update')
  await db.exec('delete from employee_schedules')
})
describe('écritures planning depuis la fiche', () => {
  it('borne catalogue et écriture à la session, au MFA et à l’entreprise', async () => {
    await expect(affecter(autre,autreEmp)).rejects.toThrow()
    await expect(affecter(ent,autreEmp)).rejects.toThrow()
    await expect(affecter(ent,emp,'modele',autreModele)).rejects.toThrow()
    await ctx('test.mfa','no'); await expect(affecter()).rejects.toThrow()
    await expect(db.query('select encheck_fiche_planning_catalogue($1,null)',[ent])).rejects.toThrow()
  })
  it('sépare les droits de lecture, création et modification', async () => {
    await ctx('test.permissions','read'); await expect(affecter()).rejects.toThrow()
    await ctx('test.permissions','read create'); await affecter()
    await expect(affecter()).rejects.toThrow()
    await ctx('test.permissions','read update'); await affecter()
  })
  it('enregistre le personnel et conserve les couleurs journalières', async () => {
    await affecter(ent,emp,'modele',modele,{couleur:'#123456'})
    await db.query(`update employee_schedules set custom_day_colors='{"2026-01-01":"#123456"}' where employee_id=$1`,[emp])
    await affecter(ent,emp,'personnel',null,{debut:'22:00',fin:'06:00',jours:[1,2],pause:true,pause_debut:'01:00',pause_fin:'01:30',couleur:'#abcdef'})
    const {rows:[r]}=await db.query('select * from employee_schedules where employee_id=$1',[emp])
    expect(r.use_custom_hours).toBe(true); expect(r.custom_day_colors).toEqual({'2026-01-01':'#123456'}); expect(r.schedule_id).toBeNull()
    await expect(affecter(ent,emp,'personnel',null,{debut:'09:00',fin:'17:00',jours:[1],pause:true,pause_debut:'20:00',pause_fin:'21:00'})).rejects.toThrow()
  })
  it('ne crée jamais un modèle général par effet secondaire', async () => {
    const p={name:'Soir',start_time:'14:00',end_time:'22:00',has_break:false,work_days:[1,2],late_tolerance_minutes:0,is_default:true}
    const {rows:[r]} = await db.query('select encheck_fiche_planning_modele_creer($1,$2) as id',[ent,p])
    const row=await db.query('select is_default from work_schedules where id=$1',[r.id]); expect(row.rows[0].is_default).toBe(false)
    expect((await db.query('select count(*)::int as n from employee_schedules')).rows[0].n).toBe(0)
  })
  it('refuse général ambigu et refuse les rôles anonymes', async () => {
    await db.query('insert into work_schedules(enterprise_id,name,is_active,is_default) values($1,$2,true,true)',[ent,'autre général'])
    await expect(affecter(ent,emp,'general',null)).rejects.toThrow()
    const {rows:[r]}=await db.query("select has_function_privilege('anon','encheck_fiche_planning_affecter(uuid,uuid,text,uuid,jsonb)','EXECUTE') as anon")
    expect(r.anon).toBe(false)
  })
})
