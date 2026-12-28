import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const ent='10000000-0000-4000-8000-000000000001', emp='20000000-0000-4000-8000-000000000001', etab='40000000-0000-4000-8000-000000000001'
const p1='30000000-0000-4000-8000-000000000001', p2='30000000-0000-4000-8000-000000000002', rect='50000000-0000-4000-8000-000000000001'
const photo=[{id:p1,calculation_type:'remaining',monthly_amount:1200,remaining_balance:5000,max_percentage_of_net:50},{id:p2,calculation_type:'remaining',monthly_amount:800,remaining_balance:3000,max_percentage_of_net:25}]
const ligne=(id,amount)=>({source:'recurring_deduction',deduction_id:id,amount})
const initial=[ligne(p1,1200),ligne(p2,800)]
let db
beforeAll(async()=>{
  db=new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.employee_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,calculation_type text,remaining_balance numeric,total_amount numeric,status text,is_active boolean,updated_at timestamptz,monthly_amount numeric,max_percentage_of_net numeric,start_date date,end_date date,encheck_arret_date date);
    create table public.payroll_deductions(enterprise_id uuid,employee_id uuid,employee_deduction_id uuid,period_start date,period_end date);
    create table public.employee_payslips(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,gross_salary numeric,details jsonb,status text,is_rectification boolean,is_deleted boolean,original_payslip_id uuid);
    create table public.encheck_paie_bulletins_remis(etablissement_id uuid,payslip_id uuid unique);
    create function public.encheck_paie_elements_revision(uuid,uuid) returns bigint language sql as $$select 1::bigint$$;`)
  for(const f of ['evenement_remboursement_candidat.sql','verification_montant_candidat.sql','raccordement_etablissement_candidat.sql','ajustement_rectification_candidat.sql','rectification_calculee_candidat.sql','rectification_bulletin_candidat.sql']) await db.exec(readFileSync(`supabase/preparations/paie-prets/${f}`,'utf8'))
})
afterAll(()=>db.close())
beforeEach(async()=>{
  await db.exec('truncate encheck_pret_rectifications_rejeu_candidat,encheck_pret_ajustements_candidat,encheck_pret_etablissement_rejeu_candidat,encheck_pret_evenements_candidat,employee_deductions,payroll_deductions,employee_payslips,encheck_paie_bulletins_remis')
  await db.query("insert into employee_deductions values($1,$3,$4,'remaining',5000,5000,'active',true,now(),1200,50,'2026-01-01',null,null),($2,$3,$4,'remaining',3000,3000,'active',true,now(),800,25,'2026-01-01',null,null)",[p1,p2,ent,emp])
  await db.query('select encheck_pret_etablissement_candidat($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)',[ent,emp,etab,'2026-10-01','2026-10-31',4000,JSON.stringify(initial),JSON.stringify(photo)])
  await db.query("insert into employee_payslips values($1,$2,$3,'2026-10-01','2026-10-31',4000,$4::jsonb,'sent',false,false,null)",[etab,ent,emp,JSON.stringify({deductions:initial,elements_paie_snapshot:{recurringDeductions:photo}})])
})
const corriger=(gross,lines,id=rect,snapshot=photo)=>db.query('select encheck_pret_rectification_calculee_candidat($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) v',[ent,emp,etab,id,gross,JSON.stringify(lines),JSON.stringify(snapshot)])
const soldes=async()=> (await db.query('select id,remaining_balance from employee_deductions order by id')).rows
const etatInitial=[{id:p1,remaining_balance:'3800'},{id:p2,remaining_balance:'2200'}]
describe('compensation candidate après vérification indépendante du brut',()=>{
  it('recalcule les plafonds, compense les différences et rejoue sans nouvelle variation',async()=>{
    const lignes=[ligne(p1,500),ligne(p2,250)]
    const premier=(await corriger(1000,lignes)).rows[0].v
    expect(premier).toHaveLength(2)
    expect((await corriger(1000,lignes)).rows[0].v).toEqual(premier)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'4500'},{id:p2,remaining_balance:'2750'}])
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(4)
    await expect(corriger(1001,lignes)).rejects.toThrow(/autre contenu/)
  })
  it('annule toute la correction si la seconde retenue ou la photographie est incohérente',async()=>{
    await expect(corriger(1000,[ligne(p1,500),ligne(p2,300)])).rejects.toThrow(/périmé ou incohérent/)
    expect(await soldes()).toEqual(etatInitial)
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(2)
    await expect(corriger(1000,[ligne(p1,500),ligne(p2,250)],rect,[{...photo[0],monthly_amount:1500},photo[1]])).rejects.toThrow(/Photographie historique du prêt modifiée/)
    expect(await soldes()).toEqual(etatInitial)
  })
  it('ajuste la période initiale sans effacer le remboursement du mois suivant',async()=>{
    await db.query("select encheck_pret_evenement_candidat($1,$2,$3,'etablissement',$4,'2026-11-01','2026-11-30',1000,null)",[ent,emp,p1,'60000000-0000-4000-8000-000000000001'])
    await corriger(1000,[ligne(p1,500),ligne(p2,250)])
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'3500'},{id:p2,remaining_balance:'2750'}])
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(5)
  })
  it('utilise le brut non arrondi, distinct du brut affiché',async()=>{
    const brut=1000.5
    expect(Math.round(brut*0.5)).toBe(500)
    expect(Math.round(Math.round(brut)*0.5)).toBe(501)
    await corriger(brut,[ligne(p1,500),ligne(p2,250)])
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'4500'},{id:p2,remaining_balance:'2750'}])
  })
  it('rattache la compensation au bulletin corrigé et conserve une seule écriture au rejeu',async()=>{
    const details={deductions:[ligne(p1,500),ligne(p2,250)],elements_paie_snapshot:{recurringDeductions:photo}}
    await db.query("insert into employee_payslips values($1,$2,$3,'2026-10-01','2026-10-31',1000,$4::jsonb,'established',true,false,$5)",[rect,ent,emp,JSON.stringify(details),etab])
    const appel=()=>db.query('select encheck_pret_rectification_bulletin_candidat($1,$2,$3,$4,$5) v',[ent,emp,etab,rect,1000])
    const v=(await appel()).rows[0].v
    expect((await appel()).rows[0].v).toEqual(v)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'4500'},{id:p2,remaining_balance:'2750'}])
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(4)
  })
  it('annule bulletin et compensations si une retenue rectifiée est incohérente',async()=>{
    await db.exec(`create function test_finaliser_rectification(p_id uuid,p_ent uuid,p_emp uuid,p_original uuid,p_details jsonb) returns jsonb language plpgsql as $$
      begin
        insert into employee_payslips values(p_id,p_ent,p_emp,'2026-10-01','2026-10-31',1000,p_details,'established',true,false,p_original);
        return encheck_pret_rectification_bulletin_candidat(p_ent,p_emp,p_original,p_id,1000);
      end $$;`)
    try {
      const details={deductions:[ligne(p1,500),ligne(p2,300)],elements_paie_snapshot:{recurringDeductions:photo}}
      await expect(db.query('select test_finaliser_rectification($1,$2,$3,$4,$5::jsonb)',[rect,ent,emp,etab,JSON.stringify(details)])).rejects.toThrow(/périmé ou incohérent/)
      expect(await soldes()).toEqual(etatInitial)
      expect((await db.query('select count(*)::int n from employee_payslips where id=$1',[rect])).rows[0].n).toBe(0)
      expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(2)
    } finally { await db.exec('drop function test_finaliser_rectification(uuid,uuid,uuid,uuid,jsonb)') }
  })
  it('refuse un bulletin hors période ou un brut différent sans toucher le solde',async()=>{
    const details={deductions:[ligne(p1,500),ligne(p2,250)],elements_paie_snapshot:{recurringDeductions:photo}}
    await db.query("insert into employee_payslips values($1,$2,$3,'2026-11-01','2026-11-30',1000,$4::jsonb,'established',true,false,$5)",[rect,ent,emp,JSON.stringify(details),etab])
    await expect(db.query('select encheck_pret_rectification_bulletin_candidat($1,$2,$3,$4,$5)',[ent,emp,etab,rect,1000])).rejects.toThrow(/ne correspondent pas/)
    await db.query("update employee_payslips set period_start='2026-10-01',period_end='2026-10-31' where id=$1",[rect])
    await expect(db.query('select encheck_pret_rectification_bulletin_candidat($1,$2,$3,$4,$5)',[ent,emp,etab,rect,1001])).rejects.toThrow(/Brut de la rectification incohérent/)
    expect(await soldes()).toEqual(etatInitial)
  })
  it('refuse les accès clients directs à la vérification privée',async()=>{
    const {rows:[v]}=await db.query(`select
      has_function_privilege('authenticated','public.encheck_pret_rectification_calculee_candidat(uuid,uuid,uuid,uuid,numeric,jsonb,jsonb)','execute') calcul,
      has_function_privilege('authenticated','public.encheck_pret_rectification_bulletin_candidat(uuid,uuid,uuid,uuid,numeric)','execute') bulletin,
      has_table_privilege('authenticated','public.encheck_pret_rectifications_rejeu_candidat','insert') recu`)
    expect(v).toEqual({calcul:false,bulletin:false,recu:false})
  })
})
