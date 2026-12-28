import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import PayrollService from '../payrollService'
import TaxationService from '../taxationService'

const e='10000000-0000-4000-8000-000000000001', s='20000000-0000-4000-8000-000000000001'
let db
beforeAll(async()=>{
  db=new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid,enterprise_id uuid,is_active boolean,salary_type text,salaire_base numeric);
    create table payroll_settings(enterprise_id uuid,include_overtime_in_payroll boolean,use_imported_variables boolean);
    create table employee_payroll_profiles(enterprise_id uuid,employee_id uuid,is_active boolean,transport_allowance numeric,housing_allowance numeric,fixed_bonus numeric,overtime_eligible boolean);
    create table employee_allowances(id uuid,enterprise_id uuid,employee_id uuid,is_active boolean,start_date date,end_date date,calculation_type text,amount numeric,percentage numeric,encheck_arret_date date);
    create table payroll_bonuses(id uuid,enterprise_id uuid,employee_id uuid,period_start date,period_end date,amount numeric);
    create table payroll_imports(id uuid,enterprise_id uuid,period_start date,period_end date);
    create table payroll_import_rows(id uuid,payroll_import_id uuid,enterprise_id uuid,employee_id uuid,is_valid boolean,data jsonb);
    create function public.encheck_paie_elements_revision(uuid,uuid) returns bigint language sql as 'select 0::bigint';`)
  await db.exec(readFileSync('supabase/preparations/paie-prets/verification_montant_candidat.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/paie-prets/brut_mensuel_simple_candidat.sql','utf8'))
})
afterAll(async()=>{vi.restoreAllMocks(); await db.close()})
beforeEach(async()=>{
  await db.exec('truncate employees,payroll_settings,employee_payroll_profiles,employee_allowances,payroll_bonuses,payroll_imports,payroll_import_rows')
  await db.query('insert into employees values($1,$2,true,\'monthly\',25)',[s,e])
  await db.query('insert into payroll_settings values($1,false,false)',[e])
  await db.query('insert into employee_payroll_profiles values($1,$2,true,10,0,0,true)',[e,s])
})
const verifier=async brut=>(await db.query("select public.encheck_paie_brut_mensuel_simple_candidat($1,$2,'2026-10-01','2026-10-31',$3) as brut",[e,s,brut])).rows[0].brut
describe('brut mensuel candidat, périmètre restreint',()=>{
  it('correspond au moteur JS, y compris sur une frontière binaire',async()=>{
    await db.query("insert into employee_allowances values ('30000000-0000-4000-8000-000000000001',$1,$2,true,'2026-01-01',null,'percentage',null,58,null)",[e,s])
    await db.query("insert into payroll_bonuses values ('40000000-0000-4000-8000-000000000001',$1,$2,'2026-10-01','2026-10-31',2)",[e,s])
    vi.spyOn(TaxationService,'calculateDetailedPayslip').mockResolvedValue({contributions:{employee:[],employer:[],totalEmployer:0},taxes:{employee:[],total:0}})
    const slip=await PayrollService.buildPayrollSlip({employee:{id:s,enterprise_id:e},profile:{salary_type:'monthly',base_salary:25,transport_allowance:10},settings:{include_overtime_in_payroll:false,use_imported_variables:false},enCheckData:{},periodStart:'2026-10-01',periodEnd:'2026-10-31',recurringAllowances:[{id:'a',calculation_type:'percentage',percentage:58}],periodBonuses:[{id:'b',amount:2}]})
    expect(slip.grossSalary).toBe(51)
    expect(await verifier(slip.grossSalary)).toBe(51)
    await expect(verifier(52)).rejects.toThrow(/Brut différent/)
  })
  it('refuse heures actives, réglages inconnus et profils manquants ou ambigus',async()=>{
    await db.query('update payroll_settings set include_overtime_in_payroll=true')
    await expect(verifier(35)).rejects.toThrow(/hors périmètre/)
    await db.query('update payroll_settings set include_overtime_in_payroll=false,use_imported_variables=null')
    await expect(verifier(35)).rejects.toThrow(/hors périmètre/)
    await db.query('update payroll_settings set use_imported_variables=false')
    await db.query('insert into employee_payroll_profiles select * from employee_payroll_profiles')
    await expect(verifier(35)).rejects.toThrow(/ambigus/)
  })
  it('ne contourne pas la garde des heures quand le profil est explicitement non éligible',async()=>{
    await db.query('update employee_payroll_profiles set overtime_eligible=false')
    await expect(verifier(35)).rejects.toThrow(/heures constatées non vérifiables/)
    await db.query('update employee_payroll_profiles set overtime_eligible=null')
    expect(await verifier(35)).toBe(35)
  })
  it('refuse un arrêt de règle qui traverse la période',async()=>{
    await db.query("insert into employee_allowances values ('30000000-0000-4000-8000-000000000001',$1,$2,true,'2026-01-01','2026-10-14','fixed',10,null,'2026-10-15')",[e,s])
    await expect(verifier(45)).rejects.toThrow(/période traverse/)
  })
  it('compare plusieurs combinaisons avec le moteur réel, sans faire confiance aux lignes affichées',async()=>{
    vi.spyOn(TaxationService,'calculateDetailedPayslip').mockResolvedValue({contributions:{employee:[],employer:[],totalEmployer:0},taxes:{employee:[],total:0}})
    let graine=11973
    const alea=()=>{graine=(graine*1664525+1013904223)>>>0;return graine}
    for (let i=0;i<75;i++) {
      const base=1+alea()%2000000, transport=alea()%10000, logement=alea()%10000, fixe=alea()%10000
      const taux=(alea()%10001)/100, prime=alea()%10000, bonus=alea()%10000
      await db.query('update employees set salaire_base=$1',[base])
      await db.query('update employee_payroll_profiles set transport_allowance=$1,housing_allowance=$2,fixed_bonus=$3',[transport,logement,fixe])
      await db.exec('truncate employee_allowances,payroll_bonuses')
      await db.query("insert into employee_allowances values ('30000000-0000-4000-8000-000000000001',$1,$2,true,'2026-01-01',null,'percentage',null,$3,null),('30000000-0000-4000-8000-000000000002',$1,$2,true,'2026-01-01',null,'fixed',$4,null,null)",[e,s,taux,prime])
      await db.query("insert into payroll_bonuses values ('40000000-0000-4000-8000-000000000001',$1,$2,'2026-10-01','2026-10-31',$3)",[e,s,bonus])
      const slip=await PayrollService.buildPayrollSlip({employee:{id:s,enterprise_id:e},profile:{salary_type:'monthly',base_salary:base,transport_allowance:transport,housing_allowance:logement,fixed_bonus:fixe},settings:{include_overtime_in_payroll:false,use_imported_variables:false},enCheckData:{},periodStart:'2026-10-01',periodEnd:'2026-10-31',recurringAllowances:[{id:'a',calculation_type:'percentage',percentage:taux},{id:'b',calculation_type:'fixed',amount:prime}],periodBonuses:[{id:'c',amount:bonus}]})
      expect(slip.error).toBeUndefined()
      expect(await verifier(slip.grossSalary)).toBe(slip.grossSalary)
      await expect(verifier(slip.grossSalary+1)).rejects.toThrow(/Brut différent/)
    }
  })
  it('ne prend que les primes du salarié et de la période et refuse un montant non couvert',async()=>{
    await db.query("insert into employee_allowances values ('30000000-0000-4000-8000-000000000001',$1,$2,true,'2026-11-01',null,'fixed',500,null,null),('30000000-0000-4000-8000-000000000002',$1,'20000000-0000-4000-8000-000000000002',true,'2026-01-01',null,'fixed',500,null,null)",[e,s])
    await db.query("insert into payroll_bonuses values ('40000000-0000-4000-8000-000000000001',$1,$2,'2026-09-01','2026-09-30',500)",[e,s])
    expect(await verifier(35)).toBe(35)
    await db.query("insert into employee_allowances values ('30000000-0000-4000-8000-000000000003',$1,$2,true,'2026-01-01',null,'fixed',1.5,null,null)",[e,s])
    await expect(verifier(37)).rejects.toThrow(/hors périmètre vérifié/)
  })
  it('recalcule les variables importées entières et distingue les retenues',async()=>{
    await db.query('update payroll_settings set use_imported_variables=true')
    await db.query("insert into payroll_imports values ('50000000-0000-4000-8000-000000000001',$1,'2026-10-01','2026-10-31')",[e])
    const importedData={prime:125,correction:-10,zero:0,autre:73,texte:'  +12 ',vide:'',retenue:'-3'}
    await db.query("insert into payroll_import_rows values ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',$1,$2,true,$3::jsonb)",[e,s,JSON.stringify(importedData)])
    vi.spyOn(TaxationService,'calculateDetailedPayslip').mockResolvedValue({contributions:{employee:[],employer:[],totalEmployer:0},taxes:{employee:[],total:0}})
    const slip=await PayrollService.buildPayrollSlip({employee:{id:s,enterprise_id:e},profile:{salary_type:'monthly',base_salary:25,transport_allowance:10},settings:{include_overtime_in_payroll:false,use_imported_variables:true},enCheckData:{},periodStart:'2026-10-01',periodEnd:'2026-10-31',importedData})
    expect(slip.grossSalary).toBe(245)
    expect(await verifier(slip.grossSalary)).toBe(slip.grossSalary)
    await expect(verifier(35)).rejects.toThrow(/Brut différent/)
    await db.query('delete from payroll_import_rows')
    expect(await verifier(35)).toBe(35)
  })
  it('reproduit le moteur sur plusieurs imports numériques et textuels entiers',async()=>{
    await db.query('update payroll_settings set use_imported_variables=true')
    await db.query("insert into payroll_imports values ('50000000-0000-4000-8000-000000000001',$1,'2026-10-01','2026-10-31')",[e])
    await db.query("insert into payroll_import_rows values ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',$1,$2,true,'{}')",[e,s])
    vi.spyOn(TaxationService,'calculateDetailedPayslip').mockResolvedValue({contributions:{employee:[],employer:[],totalEmployer:0},taxes:{employee:[],total:0}})
    let graine=54879
    const alea=()=>{graine=(graine*1664525+1013904223)>>>0;return graine}
    for (let i=0;i<50;i++) {
      const importedData={numero:alea()%100000,texte:` ${alea()%20000} `,retenue:-1*(alea()%20000),vide:''}
      await db.query('update payroll_import_rows set data=$1::jsonb',[JSON.stringify(importedData)])
      const slip=await PayrollService.buildPayrollSlip({employee:{id:s,enterprise_id:e},profile:{salary_type:'monthly',base_salary:25,transport_allowance:10},settings:{include_overtime_in_payroll:false,use_imported_variables:true},enCheckData:{},periodStart:'2026-10-01',periodEnd:'2026-10-31',importedData})
      expect(slip.error).toBeUndefined()
      expect(await verifier(slip.grossSalary)).toBe(slip.grossSalary)
    }
  })
  it('refuse les imports ambigus, mal reliés ou hors périmètre numérique',async()=>{
    await db.query('update payroll_settings set use_imported_variables=true')
    await db.query("insert into payroll_imports values ('50000000-0000-4000-8000-000000000001',$1,'2026-10-01','2026-10-31')",[e])
    await db.query("insert into payroll_import_rows values ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',$1,$2,true,'{\"prime\":1}')",[e,s])
    await db.query("insert into payroll_import_rows values ('60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001',$1,$2,true,'{}')",[e,s])
    await expect(verifier(36)).rejects.toThrow(/Imports valides multiples/)
    await db.query("delete from payroll_import_rows where id='60000000-0000-4000-8000-000000000002'")
    for (const data of [{prime:'1x'}, {prime:'1e2'}, {prime:1.5}, {prime:9007199254740992}, {prime:null}, {prime:{montant:1}}, [1]]) {
      await db.query('update payroll_import_rows set data=$1::jsonb',[JSON.stringify(data)])
      await expect(verifier(36)).rejects.toThrow(/Variable importée|Import de paie incohérent/)
    }
    await db.query("update payroll_import_rows set data='{\"prime\":1}'")
    await db.query("update payroll_imports set enterprise_id='10000000-0000-4000-8000-000000000002'")
    await expect(verifier(36)).rejects.toThrow(/Import de paie incohérent/)
  })
  it('refuse les décimales non couvertes et les droits directs',async()=>{
    await db.query('update employees set salaire_base=25.5')
    await expect(verifier(36)).rejects.toThrow(/entière indisponible/)
    const {rows:[r]}=await db.query("select has_function_privilege('authenticated','public.encheck_paie_brut_mensuel_simple_candidat(uuid,uuid,date,date,numeric)','execute') as autorise")
    expect(r.autorise).toBe(false)
  })
})
