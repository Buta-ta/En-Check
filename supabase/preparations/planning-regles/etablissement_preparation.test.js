import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
const ENT='10000000-0000-0000-0000-000000000001', AUTRE='10000000-0000-0000-0000-000000000002', ADMIN='20000000-0000-0000-0000-000000000001', EMP='30000000-0000-0000-0000-000000000001'
const source=readFileSync('supabase/preparations/planning-regles/etablissement_preparation.sql','utf8')
let db
const auth=(mfa='oui', custom='non', permission='oui')=>db.query("select set_config('test.mfa',$1,true),set_config('test.custom',$2,true),set_config('test.permission',$3,true)",[mfa,custom,permission])
const etablir=(ent=ENT,photo={net_fictif:123},debut='2026-10-01',fin='2026-10-31')=>db.query('select public.encheck_paie_etablir_bulletin_v1($1,$2,$3,$4,$5) data',[ent,EMP,debut,fin,photo])
async function echec(action){await db.exec('savepoint essai');try{await action();throw new Error('Échec attendu')}catch(e){await db.exec('rollback to savepoint essai; release savepoint essai');return e}}
async function deverrouillerPourTest(){
 const m=source.match(/create function public\.encheck_paie_etablir_bulletin_v1[\s\S]*?end \$\$;/i)
 if(!m || !m[0].includes('if true then')) throw new Error('Verrou introuvable')
 await db.exec('reset role');await db.exec(m[0].replace('create function','create or replace function').replace('if true then','if false then'));await db.exec('set local role authenticated')
}
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;
 create table public.admins(id uuid primary key);
 create table public.enterprises(id uuid primary key);
 create table public.employees(id uuid primary key,enterprise_id uuid,is_active boolean);
 create table public.employee_payslips_archive(ligne jsonb);
 create table public.employee_payslips(enterprise_id uuid,employee_id uuid,period_start date,period_end date);
 create function public.current_admin_id() returns uuid language sql stable as $$select '${ADMIN}'::uuid$$;
 create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
 create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('test.mfa',true)='oui'$$;
 create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1='${ENT}'::uuid$$;
 create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when current_setting('test.custom',true)='oui' then '${ADMIN}'::uuid else null end$$;
 create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select current_setting('test.permission',true)='oui'$$;
 insert into public.admins values('${ADMIN}');insert into public.enterprises values('${ENT}'),('${AUTRE}');insert into public.employees values('${EMP}','${ENT}',true);`)
 await db.exec("select set_config('encheck.regles.preparation_autorisee','oui',false)");await db.exec(source)
})
afterAll(async()=>db.close())
beforeEach(async()=>{await db.exec('begin');await auth();await db.exec('grant execute on function public.encheck_paie_etablir_bulletin_v1(uuid,uuid,date,date,jsonb) to authenticated; set local role authenticated')})
afterEach(async()=>db.exec('rollback'))
describe('Établissement préparé sans activation ni preuve Auth réelle',()=>{
 it('ne livre aucun accès aux clients ni à la photographie',async()=>{
  await db.exec('reset role; revoke execute on function public.encheck_paie_etablir_bulletin_v1(uuid,uuid,date,date,jsonb) from authenticated')
  const r=await db.query("select has_function_privilege('authenticated','public.encheck_paie_etablir_bulletin_v1(uuid,uuid,date,date,jsonb)','execute') f,has_table_privilege('authenticated','public.encheck_bulletin_etabli_preparation','select') t")
  expect(r.rows[0]).toEqual({f:false,t:false})
 })
 it('refuse un établissement valide tant que le verrou est fermé',async()=>{
  expect((await echec(()=>etablir())).code).toBe('55000');await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_bulletin_etabli_preparation')).rows[0].n).toBe(0)
 })
 it('refuse absence de MFA, entreprise étrangère et rôle personnalisé sans droit paie',async()=>{
  await auth('non');expect((await echec(()=>etablir())).code).toBe('42501')
  await auth();expect((await echec(()=>etablir(AUTRE))).code).toBe('42501')
  await auth('oui','oui','non');expect((await echec(()=>etablir())).code).toBe('42501')
 })
 it('refuse une photographie vide ou une période invalide',async()=>{
  expect((await echec(()=>etablir(ENT,{}))).code).toBe('22023')
  expect((await echec(()=>etablir(ENT,{fictif:true},'2026-11-01','2026-10-31'))).code).toBe('22023')
 })
 it('dans une simulation isolée, conserve une photographie immuable sans doublon',async()=>{
  await deverrouillerPourTest();expect((await etablir()).rows[0].data.etabli).toBe(true)
  expect((await echec(()=>etablir())).code).toBe('23505');await db.exec('reset role')
  expect((await echec(()=>db.query("update public.encheck_bulletin_etabli_preparation set photographie='{}'::jsonb"))).code).toBe('55000')
  expect((await db.query('select photographie from public.encheck_bulletin_etabli_preparation')).rows[0].photographie).toEqual({net_fictif:123})
 })
 it('refuse tout chevauchement, mais pas une période voisine, en simulation',async()=>{
  await deverrouillerPourTest();await etablir()
  expect((await echec(()=>etablir(ENT,{fictif:456},'2026-10-31','2026-11-15'))).code).toBe('23505')
  expect((await echec(()=>etablir(ENT,{fictif:456},'2026-09-01','2026-10-01'))).code).toBe('23505')
  expect((await etablir(ENT,{fictif:456},'2026-11-01','2026-11-30')).rows[0].data.etabli).toBe(true)
 })
 it('un bulletin historique d’un autre salarié ne bloque pas la période',async()=>{
  await deverrouillerPourTest()
  await db.exec(`reset role;insert into public.employee_payslips values('${ENT}','30000000-0000-0000-0000-000000000002','2026-10-01','2026-10-31');set local role authenticated`)
  expect((await etablir()).rows[0].data.etabli).toBe(true)
 })
 it('refuse un chevauchement avec une archive seule et une archive illisible',async()=>{
  await deverrouillerPourTest()
  await db.exec(`reset role;insert into public.employee_payslips_archive values('{"enterprise_id":"${ENT}","employee_id":"${EMP}","period_start":"2026-10-01","period_end":"2026-10-31","net_fictif":123}');set local role authenticated`)
  expect((await echec(()=>etablir())).code).toBe('23505')
  await db.exec(`reset role;delete from public.employee_payslips_archive;insert into public.employee_payslips_archive values('{}');set local role authenticated`)
  expect((await echec(()=>etablir())).code).toBe('55000')
 })
 it('refuse un bulletin historique chevauchant ou une période historique illisible',async()=>{
  await deverrouillerPourTest();await db.exec(`reset role;insert into public.employee_payslips values('${ENT}','${EMP}','2026-10-15','2026-11-15');set local role authenticated`)
  expect((await echec(()=>etablir())).code).toBe('23505')
  await db.exec(`reset role;delete from public.employee_payslips;insert into public.employee_payslips values('${ENT}','${EMP}',null,'2026-11-15');set local role authenticated`)
  expect((await echec(()=>etablir())).code).toBe('55000')
 })

})
