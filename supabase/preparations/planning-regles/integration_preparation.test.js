import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest'

// Ce test réunit les vrais SQL de préparation, jamais les services réels.
// Les identités et tables sont des fixtures, la base est éphémère et le verrou
// ne s'ouvre que dans la transaction du test. Aucun résultat ne prouve Auth/RLS.
const ENT='10000000-0000-0000-0000-000000000001', ADMIN='20000000-0000-0000-0000-000000000001', MANAGER='20000000-0000-0000-0000-000000000002', EMP='30000000-0000-0000-0000-000000000001', EMP2='30000000-0000-0000-0000-000000000002'
const fichiers=['reglages_preparation.sql','etablissement_preparation.sql','correction_preparation.sql','remise_preparation.sql'].map(n=>readFileSync(`supabase/preparations/planning-regles/${n}`,'utf8'))
let db
const acteur=id=>db.query("select set_config('test.id',$1,true)",[id])
async function echec(action){await db.exec('savepoint essai');try{await action();throw new Error('Échec attendu')}catch(e){await db.exec('rollback to savepoint essai; release savepoint essai');return e}}
const corriger=(emp=EMP,confirmation=false)=>db.query("select public.encheck_planning_exception_corriger_v1($1,$2,(clock_timestamp() at time zone 'UTC')::date-30,0,'travail',$3,'Correction terrain',$4) data",[ENT,emp,{debut:'09:00',fin:'17:00',pause:false},confirmation])
async function ouvrirEnMemoire(){
 await db.exec('reset role')
 for (const [sql,nom] of fichiers.map((s,i)=>[s,['encheck_planning_regles_v1_enregistrer','encheck_paie_etablir_bulletin_v1','encheck_planning_exception_corriger_v1','encheck_paie_remettre_etabli_preparation'][i]])) {
  const m=sql.match(new RegExp(`create function public\\.${nom}[\\s\\S]*?end \\$\\$;`,'i'))
  if(!m || !m[0].includes('if true then')) throw new Error(`Verrou de test introuvable : ${nom}`)
  await db.exec(m[0].replace('create function','create or replace function').replace('if true then','if false then'))
 }
 await db.exec('set local role authenticated')
}
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;
 create table public.admins(id uuid primary key,role text,is_active boolean);
 create table public.enterprises(id uuid primary key,module_planning boolean,timezone text);
 create table public.employees(id uuid primary key,enterprise_id uuid,is_active boolean);
 create table public.employee_payslips_archive(ligne jsonb);
 create table public.employee_payslips(id uuid primary key default '40000000-0000-0000-0000-000000000001',enterprise_id uuid,employee_id uuid,period_start date,period_end date,currency text,gross_salary numeric,net_salary numeric,total_earnings numeric,total_deductions numeric,worked_days numeric,worked_hours numeric,overtime_hours numeric,overtime_amount numeric,absence_days numeric,taxable_income numeric,income_tax numeric,employee_contributions numeric,employer_contributions numeric,bonuses_total numeric,deductions_total numeric,details jsonb,is_deleted boolean,deleted_at timestamptz,deleted_by uuid,sent_by uuid,status text,sent_at timestamptz);
 create table public.encheck_horaire_exception_datee(enterprise_id uuid,employee_id uuid,date_travail date,etat text,horaire jsonb,revision integer,modifie_par uuid,modifie_le timestamptz default now(),primary key(enterprise_id,employee_id,date_travail));
 create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('test.id',true),'')::uuid$$;
 create function public.encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
 create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select true$$;
 create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
 create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select true$$;
 create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1='${ENT}'::uuid$$;
 create function public.encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$select $1='${ENT}'::uuid and current_setting('test.id',true)<>''$$;
 insert into public.admins values('${ADMIN}','admin',true),('${MANAGER}','manager',true);
 insert into public.enterprises values('${ENT}',true,'UTC');insert into public.employees values('${EMP}','${ENT}',true),('${EMP2}','${ENT}',true);`)
 await db.exec("select set_config('encheck.regles.preparation_autorisee','oui',false)");for(const sql of fichiers) await db.exec(sql)
})
afterAll(async()=>db.close())
beforeEach(async()=>{
 await db.exec('begin');await acteur(ADMIN)
 await db.exec('grant execute on function public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer),public.encheck_paie_etablir_bulletin_v1(uuid,uuid,date,date,jsonb),public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean),public.encheck_paie_remettre_etabli_preparation(bigint) to authenticated; set local role authenticated')
})
afterEach(async()=>db.exec('rollback'))
describe('quatre préparations assemblées en base éphémère',()=>{
 it('sans déverrouillage fictif, aucune des trois opérations ne réussit',async()=>{
  expect((await echec(()=>db.query('select public.encheck_planning_regles_v1_enregistrer($1,30,0)',[ENT]))).code).toBe('55000')
  expect((await echec(()=>db.query("select public.encheck_paie_etablir_bulletin_v1($1,$2,current_date-40,current_date,$3)",[ENT,EMP,{montant_fictif:123}]))).code).toBe('55000')
  expect((await echec(()=>corriger())).code).toBe('55000')
 })
 it('en simulation seulement : réglage, établissement, refus manager, correction administrateur et conservation du bulletin',async()=>{
  await ouvrirEnMemoire()
  await db.query('select public.encheck_planning_regles_v1_enregistrer($1,30,0)',[ENT])
  await db.query("select public.encheck_paie_etablir_bulletin_v1($1,$2,(clock_timestamp() at time zone 'UTC')::date-40,(clock_timestamp() at time zone 'UTC')::date,$3)",[ENT,EMP,{montant_fictif:123}])
  await acteur(MANAGER)
  expect((await echec(()=>corriger())).code).toBe('42501')
  expect((await echec(()=>corriger(EMP2))).code).toBe('42501')
  await acteur(ADMIN)
  expect((await corriger(EMP2)).rows[0].data.enregistre).toBe(true)
  expect((await echec(()=>corriger())).code).toBe('22023')
  expect((await corriger(EMP,true)).rows[0].data.enregistre).toBe(true)
  await db.exec('reset role')
  expect((await db.query('select photographie from public.encheck_bulletin_etabli_preparation')).rows[0].photographie).toEqual({montant_fictif:123})
  expect((await db.query('select count(*)::int n from public.employee_payslips')).rows[0].n).toBe(0)
  expect((await db.query('select bulletin_protege from public.encheck_planning_corrections_journal_preparation order by id')).rows).toEqual([{bulletin_protege:false},{bulletin_protege:true}])
 })
 it('en simulation : la remise utilise la preuve, puis la correction ne change pas le bulletin remis',async()=>{
  await ouvrirEnMemoire()
  const date=(await db.query("select ((clock_timestamp() at time zone 'UTC')::date-1)::text d,(clock_timestamp() at time zone 'UTC')::date::text f")).rows[0]
  const photo={enterprise_id:ENT,employee_id:EMP,period_start:date.d,period_end:date.f,currency:'XOF',gross_salary:100,net_salary:90,details:{fixture:true}}
  const preuve=(await db.query('select public.encheck_paie_etablir_bulletin_v1($1,$2,$3,$4,$5) data',[ENT,EMP,date.d,date.f,photo])).rows[0].data
  const remis=(await db.query('select public.encheck_paie_remettre_etabli_preparation($1) data',[preuve.id])).rows[0].data
  expect(remis.remis).toBe(true)
  expect((await echec(()=>db.query('select public.encheck_paie_remettre_etabli_preparation($1)',[preuve.id]))).code).toBe('23505')
  expect((await echec(()=>db.query("select public.encheck_planning_exception_corriger_v1($1,$2,$3,0,'repos',null,'Correction terrain',false)",[ENT,EMP,date.d]))).code).toBe('22023')
  const corrige=await db.query("select public.encheck_planning_exception_corriger_v1($1,$2,$3,0,'repos',null,'Correction terrain',true) data",[ENT,EMP,date.d])
  expect(corrige.rows[0].data.enregistre).toBe(true)
  await db.exec('reset role')
  expect((await db.query('select net_salary,details,status from public.employee_payslips')).rows).toEqual([{net_salary:'90',details:{fixture:true},status:'sent'}])
  expect((await db.query('select photographie from public.encheck_bulletin_etabli_preparation')).rows[0].photographie).toEqual(photo)
 })

})
