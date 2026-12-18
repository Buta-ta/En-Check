import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
const ENT='10000000-0000-0000-0000-000000000001', AUTRE='10000000-0000-0000-0000-000000000002'
const ADMIN='20000000-0000-0000-0000-000000000001', MANAGER='20000000-0000-0000-0000-000000000002', EMP='30000000-0000-0000-0000-000000000001', EMP2='30000000-0000-0000-0000-000000000002'
const source=readFileSync('supabase/preparations/planning-regles/correction_preparation.sql','utf8')
const reglages=readFileSync('supabase/preparations/planning-regles/reglages_preparation.sql','utf8')
const etablissement=readFileSync('supabase/preparations/planning-regles/etablissement_preparation.sql','utf8')
let db
const auth=id=>db.query("select set_config('test.id',$1,true)",[id])
const horaire={debut:'09:00',fin:'17:00',pause:false}
const corriger=({ent=ENT,emp=EMP,age=1,revision=0,etat='travail',plage=horaire,motif='Correction terrain',confirmation=false}={})=>db.query("select public.encheck_planning_exception_corriger_v1($1,$2,(clock_timestamp() at time zone 'UTC')::date-$3::integer,$4,$5,$6,$7,$8) as data",[ent,emp,age,revision,etat,plage,motif,confirmation])
async function echec(action) { await db.exec('savepoint essai'); try { await action(); throw new Error('Échec attendu') } catch(e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e } }
async function deverrouillerPourTest(){
 const m=source.match(/create function public\.encheck_planning_exception_corriger_v1[\s\S]*?end \$\$;/i)
 if(!m || !m[0].includes('if true then')) throw new Error('Verrou introuvable')
 await db.exec('reset role'); await db.exec(m[0].replace('create function','create or replace function').replace('if true then','if false then')); await db.exec('set local role authenticated')
}
beforeAll(async()=>{
 db=new PGlite(); await db.exec(`create role anon; create role authenticated;
 create table public.admins(id uuid primary key,role text,is_active boolean);
 create table public.enterprises(id uuid primary key,module_planning boolean,timezone text);
 create table public.employees(id uuid primary key,enterprise_id uuid,is_active boolean);
 create table public.employee_payslips_archive(ligne jsonb);
 create table public.employee_payslips(id bigint generated always as identity,enterprise_id uuid,employee_id uuid,period_start date,period_end date,details jsonb);
 create table public.encheck_bulletin_etabli_preparation(enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb);
 create table public.encheck_horaire_exception_datee(enterprise_id uuid,employee_id uuid,date_travail date,etat text,horaire jsonb,revision integer,modifie_par uuid,modifie_le timestamptz default now(),primary key(enterprise_id,employee_id,date_travail));
 create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('test.id',true),'')::uuid$$;
 create function public.encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
 create function public.encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$select $1='${ENT}'::uuid and current_setting('test.id',true)<>''$$;
 insert into public.admins values('${ADMIN}','admin',true),('${MANAGER}','manager',true);
 insert into public.enterprises values('${ENT}',true,'UTC'),('${AUTRE}',true,'UTC');
 insert into public.employees values('${EMP}','${ENT}',true),('${EMP2}','${ENT}',true);`)
 const helper=etablissement.match(/create function public\.encheck_archive_bulletin_couvre_preparation[\s\S]*?end \$\$;/i)
 if (!helper) throw new Error('Helper archive introuvable')
 await db.exec(helper[0]); await db.exec("select set_config('encheck.regles.preparation_autorisee','oui',false)"); await db.exec(reglages); await db.exec(source)
})
afterAll(async()=>db.close())
beforeEach(async()=>{await db.exec('begin'); await auth(ADMIN); await db.exec('grant execute on function public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean), public.encheck_planning_correction_v1_preparer(uuid,uuid,date) to authenticated; set local role authenticated')})
afterEach(async()=>db.exec('rollback'))
describe('Correction datée préparée et verrouillée — fixtures, sans Auth réelle',()=>{
 it('ne donne aucun droit client dans le script',async()=>{
  await db.exec('reset role; revoke execute on function public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean) from authenticated')
  expect((await db.query("select has_function_privilege('authenticated','public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean)','execute') ok")).rows[0].ok).toBe(false)
 })
 it('la prélecture ne révèle aucune donnée paie et confirme que la protection est inactive',async()=>{
  const r=await db.query("select public.encheck_planning_correction_v1_preparer($1,$2,current_date) data",[ENT,EMP])
  expect(r.rows[0].data).toEqual({protection_active:false})
  expect((await echec(()=>db.query('select public.encheck_planning_correction_v1_preparer($1,$2,current_date)',[AUTRE,EMP]))).code).toBe('42501')
 })
 it('refuse même une correction valide avant toute activation',async()=>{
  expect((await echec(()=>corriger())).code).toBe('55000'); await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
 })
 it('en simulation seulement, applique 7 jours et conserve les versions dans le journal',async()=>{
  await deverrouillerPourTest(); await auth(ADMIN)
  expect((await echec(()=>corriger({age:8}))).code).toBe('22023')
  expect((await echec(()=>corriger({age:1,motif:' '}))).code).toBe('22023')
  expect((await corriger({age:7})).rows[0].data.revision).toBe(1)
  expect((await echec(()=>corriger({age:7}))).code).toBe('40001')
  await corriger({age:7,revision:1,etat:'repos',plage:null}); await db.exec('reset role')
  const r=await db.query('select avant,apres from public.encheck_planning_corrections_journal_preparation order by id')
  expect(r.rows).toHaveLength(2); expect(r.rows[0].avant).toBeNull(); expect(r.rows[1]).toMatchObject({avant:{etat:'travail',revision:1},apres:{etat:'repos',revision:2}})
 })
 it('protège uniquement le salarié du bulletin et exige un admin confirmé',async()=>{
  await deverrouillerPourTest(); await db.exec(`reset role; insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,details) values('${ENT}','${EMP}',current_date-10,current_date+10,'{"net":123}'::jsonb); set local role authenticated`)
  await auth(MANAGER); expect((await echec(()=>corriger())).code).toBe('42501'); expect((await echec(()=>corriger({emp:EMP2}))).code).toBe('42501')
  await auth(ADMIN); expect((await corriger({emp:EMP2})).rows[0].data.enregistre).toBe(true); expect((await echec(()=>corriger())).code).toBe('22023'); expect((await corriger({confirmation:true})).rows[0].data.enregistre).toBe(true)
  await db.exec('reset role'); expect((await db.query('select details from public.employee_payslips')).rows[0].details).toEqual({net:123})
 })
 it('refuse un manager tant que son périmètre individuel ne peut pas être vérifié',async()=>{
  await deverrouillerPourTest();await auth(MANAGER)
  expect((await echec(()=>corriger({age:0,motif:null}))).code).toBe('42501')
  await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
 })
 it('une archive seule protège la période sans exposer son contenu',async()=>{
  await deverrouillerPourTest()
  await db.exec(`reset role;insert into public.employee_payslips_archive values(jsonb_build_object('enterprise_id','${ENT}','employee_id','${EMP}','period_start',(current_date-10)::text,'period_end',current_date::text,'montant',123));set local role authenticated`)
  expect((await echec(()=>corriger())).code).toBe('22023')
  expect((await corriger({confirmation:true})).rows[0].data.enregistre).toBe(true)
  expect((await corriger({emp:EMP2})).rows[0].data.enregistre).toBe(true)
  await db.exec('reset role')
  expect((await db.query('select bulletin_protege from public.encheck_planning_corrections_journal_preparation order by id')).rows).toEqual([{bulletin_protege:true},{bulletin_protege:false}])
 })
 it('une archive mal identifiée ou une date de période invalide bloque la correction',async()=>{
  await deverrouillerPourTest()
  await db.exec(`reset role;insert into public.employee_payslips_archive values('{"employee_id":"${EMP}"}');set local role authenticated`)
  expect((await echec(()=>corriger())).code).toBe('55000')
  await db.exec(`reset role;delete from public.employee_payslips_archive;insert into public.employee_payslips_archive values('{"enterprise_id":"${ENT}","employee_id":"${EMP}","period_start":"2026-02-30","period_end":"2026-03-10"}');set local role authenticated`)
  expect((await echec(()=>corriger())).code).toBe('55000')
 })
 it('refuse un bulletin de période incohérente au lieu de supposer la période ouverte',async()=>{
  await deverrouillerPourTest(); await db.exec(`reset role; insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end) values('${ENT}','${EMP}',null,current_date); set local role authenticated`)
  expect((await echec(()=>corriger())).code).toBe('55000')
 })
 it('annule l’exception lorsque le journal ne peut pas être écrit',async()=>{
  await deverrouillerPourTest(); await db.exec('reset role; alter table public.encheck_planning_corrections_journal_preparation add constraint journal_impossible check(false); set local role authenticated')
  expect((await echec(()=>corriger())).code).toBe('23514'); await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
 })
 it('refuse une pause hors service et l’accès à une autre entreprise',async()=>{
  await deverrouillerPourTest(); expect((await echec(()=>corriger({plage:{...horaire,pause:true,pause_debut:'18:00',pause_fin:'19:00'}}))).code).toBe('22023')
  expect((await echec(()=>corriger({ent:AUTRE}))).code).toBe('42501')
 })
 it('accepte aujourd’hui sans motif si aucun bulletin ne couvre la date',async()=>{
  await deverrouillerPourTest(); await auth(ADMIN)
  expect((await corriger({age:0,motif:null})).rows[0].data.enregistre).toBe(true)
 })
 it('applique 30 jours uniquement après réglage et conserve la frontière',async()=>{
  await deverrouillerPourTest(); await db.exec(`reset role; insert into public.encheck_planning_regles_preparation(enterprise_id,delai_jours,revision,modifie_par) values('${ENT}',30,1,'${ADMIN}'); set local role authenticated`)
  expect((await corriger({age:30})).rows[0].data.revision).toBe(1)
  expect((await echec(()=>corriger({age:31}))).code).toBe('22023')
 })

 it('protège en simulation un bulletin établi mais non envoyé, sans exposer son contenu',async()=>{
  await deverrouillerPourTest(); await db.exec(`reset role; insert into public.encheck_bulletin_etabli_preparation values('${ENT}','${EMP}',current_date-10,current_date+10,'{"montant":123}'::jsonb); set local role authenticated`)
  await auth(MANAGER); expect((await echec(()=>corriger())).code).toBe('42501')
  await auth(ADMIN); expect((await corriger({confirmation:true})).rows[0].data.enregistre).toBe(true)
  await db.exec('reset role'); expect((await db.query('select photographie from public.encheck_bulletin_etabli_preparation')).rows[0].photographie).toEqual({montant:123})
 })

})
