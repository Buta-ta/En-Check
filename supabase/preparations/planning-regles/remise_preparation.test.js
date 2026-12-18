import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'
const ENT='10000000-0000-0000-0000-000000000001', ADMIN='20000000-0000-0000-0000-000000000001', EMP='30000000-0000-0000-0000-000000000001', SLIP='40000000-0000-0000-0000-000000000001'
const source=readFileSync('supabase/preparations/planning-regles/remise_preparation.sql','utf8')
const etablissement=readFileSync('supabase/preparations/planning-regles/etablissement_preparation.sql','utf8')
let db
async function echec(f){await db.exec('savepoint essai');try{await f();throw new Error('Échec attendu')}catch(e){await db.exec('rollback to savepoint essai; release savepoint essai');return e}}
const remettre=()=>db.query('select public.encheck_paie_remettre_etabli_preparation(1) data')
async function deverrouiller(){const m=source.match(/create function public\.encheck_paie_remettre_etabli_preparation[\s\S]*?end \$\$;/i);if(!m || !m[0].includes('if true then')) throw new Error('Verrou manquant');await db.exec('reset role');await db.exec(m[0].replace('create function','create or replace function').replace('if true then','if false then'));await db.exec('set local role authenticated')}
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;
 create table public.employee_payslips_archive(ligne jsonb);
 create table public.encheck_bulletin_etabli_preparation(id bigint primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb);
 create table public.employee_payslips(id uuid primary key default '${SLIP}',enterprise_id uuid,employee_id uuid,period_start date,period_end date,currency text,gross_salary numeric,net_salary numeric,total_earnings numeric,total_deductions numeric,worked_days numeric,worked_hours numeric,overtime_hours numeric,overtime_amount numeric,absence_days numeric,taxable_income numeric,income_tax numeric,employee_contributions numeric,employer_contributions numeric,bonuses_total numeric,deductions_total numeric,details jsonb,is_deleted boolean,deleted_at timestamptz,deleted_by uuid,sent_by uuid,status text,sent_at timestamptz);
 create function public.current_admin_id() returns uuid language sql stable as $$select '${ADMIN}'::uuid$$;
 create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
 create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('test.mfa',true)='oui'$$;
 create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1='${ENT}'::uuid$$;
 create function public.encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
 create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select false$$;`)
 const helper=etablissement.match(/create function public\.encheck_archive_bulletin_couvre_preparation[\s\S]*?end \$\$;/i)
 if(!helper) throw new Error('Helper archive introuvable')
 await db.exec(helper[0]);await db.exec("select set_config('encheck.regles.preparation_autorisee','oui',false)");await db.exec(source)
})
afterAll(async()=>db.close())
beforeEach(async()=>{
 await db.exec('begin');await db.exec("select set_config('test.mfa','oui',true)")
 await db.query('insert into public.encheck_bulletin_etabli_preparation values(1,$1,$2,$3,$4,$5)',[ENT,EMP,'2026-10-01','2026-10-31',{enterprise_id:ENT,employee_id:EMP,period_start:'2026-10-01',period_end:'2026-10-31',currency:'XOF',gross_salary:100,net_salary:90,details:{fictif:true}}])
 await db.exec('grant execute on function public.encheck_paie_remettre_etabli_preparation(bigint) to authenticated;set local role authenticated')
})
afterEach(async()=>db.exec('rollback'))
describe('remise préparée depuis une preuve, sans activation réelle',()=>{
 it('refuse toute remise en état livré et ne donne aucun grant client',async()=>{
  expect((await echec(remettre)).code).toBe('55000');await db.exec('reset role; revoke execute on function public.encheck_paie_remettre_etabli_preparation(bigint) from authenticated')
  expect((await db.query("select has_function_privilege('authenticated','public.encheck_paie_remettre_etabli_preparation(bigint)','execute') ok")).rows[0].ok).toBe(false)
  expect((await db.query('select count(*)::int n from public.employee_payslips')).rows[0].n).toBe(0)
 })
 it('refuse sans MFA',async()=>{await db.exec("select set_config('test.mfa','non',true)");expect((await echec(remettre)).code).toBe('42501')})
 it('en simulation remet la photographie existante et refuse une seconde remise',async()=>{
  await deverrouiller();expect((await remettre()).rows[0].data).toEqual({remis:true,id:SLIP})
  expect((await echec(remettre)).code).toBe('23505');await db.exec('reset role')
  const r=await db.query('select net_salary,details,status from public.employee_payslips');expect(r.rows).toEqual([{net_salary:'90',details:{fictif:true},status:'sent'}])
  expect((await db.query('select photographie->>\'net_salary\' net from public.encheck_bulletin_etabli_preparation')).rows[0].net).toBe('90')
 })
 it('refuse une photographie visant un autre salarié',async()=>{
  await deverrouiller();await db.exec("reset role;update public.encheck_bulletin_etabli_preparation set photographie=jsonb_set(photographie,'{employee_id}','\"autre\"');set local role authenticated")
  expect((await echec(remettre)).code).toBe('22023')
 })
 it('refuse une archive couvrante apparue après établissement',async()=>{
  await deverrouiller();await db.exec(`reset role;insert into public.employee_payslips_archive values('{"enterprise_id":"${ENT}","employee_id":"${EMP}","period_start":"2026-10-01","period_end":"2026-10-31"}');set local role authenticated`)
  expect((await echec(remettre)).code).toBe('23505')
 })
 it('une erreur d’insertion ne modifie pas la preuve et ne crée aucun bulletin',async()=>{
  await deverrouiller();await db.exec('reset role;alter table public.employee_payslips add constraint insertion_impossible check(false);set local role authenticated')
  expect((await echec(remettre)).code).toBe('23514');await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.employee_payslips')).rows[0].n).toBe(0)
  expect((await db.query('select count(*)::int n from public.encheck_bulletin_etabli_preparation')).rows[0].n).toBe(1)
 })
})
