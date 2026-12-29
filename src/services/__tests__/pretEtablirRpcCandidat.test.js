import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent='10000000-0000-4000-8000-000000000001', a='20000000-0000-4000-8000-000000000001', b='20000000-0000-4000-8000-000000000002', p1='30000000-0000-4000-8000-000000000001'
let db
const photo=()=>({enterprise_id:ent,employee_id:a,period_start:'2026-10-01',period_end:'2026-10-31',gross_salary:10000,net_salary:9000,currency:'XOF',details:{brut_non_arrondi:10000,elements_paie_revision:1,elements_paie_snapshot:{recurringDeductions:[{id:p1,calculation_type:'remaining',monthly_amount:500,remaining_balance:1000,max_percentage_of_net:null}]},deductions:[{source:'recurring_deduction',deduction_id:p1,amount:500}]}})
const etablir=p=>db.query('select public.encheck_paie_bulletin_etablir_pret_candidat_v1($1,$2,$3,$4,$5::jsonb) v',[ent,a,'2026-10-01','2026-10-31',JSON.stringify(p)])
beforeAll(async()=>{db=new PGlite(); await db.exec(`create role anon; create role authenticated;
    create table public.admin_permission_rpc_reviews(name text primary key,fingerprint text not null);
    create table employees(id uuid primary key,enterprise_id uuid not null);
    create table encheck_mode_pause_entreprise(enterprise_id uuid primary key,session_autorisee boolean not null default false,bascule_effectuee boolean not null default false);
    create table employee_payslips(id uuid primary key default gen_random_uuid(),enterprise_id uuid not null,employee_id uuid not null,period_start date not null,period_end date not null,gross_salary numeric,net_salary numeric,total_earnings numeric,total_deductions numeric,currency text,worked_days numeric,worked_hours numeric,overtime_hours numeric,overtime_amount numeric,absence_days numeric,taxable_income numeric,income_tax numeric,employee_contributions numeric,employer_contributions numeric,bonuses_total numeric,deductions_total numeric,details jsonb,sent_by uuid,sent_at timestamptz,status text,est_vivant boolean not null default true,is_rectification boolean not null default false,original_payslip_id uuid references employee_payslips(id),rectification_reason text,is_deleted boolean not null default false,deleted_at timestamptz,deleted_by uuid,unique(enterprise_id,employee_id,period_start,period_end,est_vivant));
    create table payroll_bonuses(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,updated_at timestamptz,cnss_rubrique text);
    create table payroll_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,employee_deduction_id uuid);
    create table employee_allowances(id uuid primary key,enterprise_id uuid,employee_id uuid,start_date date,end_date date,is_active boolean,calculation_type text,amount numeric,percentage numeric,updated_at timestamptz);
    create table employee_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,start_date date,end_date date,is_active boolean,calculation_type text,monthly_amount numeric,remaining_balance numeric,total_amount numeric,updated_at timestamptz,status text,max_percentage_of_net numeric);
    create table encheck_paie_bulletins_remis(etablissement_id uuid,payslip_id uuid);
    create table encheck_planning_bulletin_periodes(enterprise_id uuid,employee_id uuid,period_start date,period_end date);
    create table encheck_paie_bulletins_etablis(id uuid primary key default gen_random_uuid(),enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb,etabli_par uuid,etabli_le timestamptz default now(),unique(enterprise_id,employee_id,period_start,period_end));
    create table admins(id uuid primary key,role text,is_active boolean);
    create function current_admin_id() returns uuid language sql stable as $$select case when current_setting('test.droits',true)='oui' then '${a}'::uuid end$$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$select true$$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$select p='${ent}'::uuid$$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
    create function encheck_custom_has_permission(m text,x text,e uuid) returns boolean language sql stable as $$select true$$;
    create function encheck_custom_row_allowed(t text,x text,r jsonb) returns boolean language sql stable as $$select true$$;
    insert into employees values('${a}','${ent}'),('${b}','${ent}'); insert into admins values('${a}','admin',true);
    create function encheck_paie_historique_ecarte_prive(uuid,uuid,date,date,uuid) returns boolean language sql as $$ select not exists(select 1 from encheck_paie_bulletins_etablis e where e.enterprise_id=$1 and e.employee_id=$2 and e.period_start<=$4 and e.period_end>=$3) $$;
    create function encheck_planning_periode_bulletin_proteger(uuid,uuid,date,date,text,text) returns void language sql as $$ insert into encheck_planning_bulletin_periodes values($1,$2,$3,$4) $$;
    alter table employee_payslips enable row level security;
    grant select on employees to authenticated; grant select,insert,update on employee_payslips to authenticated;
    create policy lecture on employee_payslips for select to authenticated using (enterprise_id='${ent}');
    create policy creation on employee_payslips for insert to authenticated with check (enterprise_id='${ent}');
    create policy modification on employee_payslips for update to authenticated using (enterprise_id='${ent}') with check (enterprise_id='${ent}');
    alter table employee_deductions enable row level security; grant select on employee_deductions to authenticated;
    create policy tout_masque on employee_deductions for select to authenticated using (false);`)
  for(const f of ['supabase/migrations/20261228090000_fiche_paie_elements_ponctuels.sql',...['evenement_remboursement_candidat.sql','garde_historique_candidat.sql','verification_montant_candidat.sql','raccordement_etablissement_candidat.sql','controle_rectification_candidat.sql','controle_remise_candidat.sql','etablissement_rpc_candidat.sql'].map(f=>`supabase/preparations/paie-prets/${f}`)]) await db.exec(readFileSync(f,'utf8'))
})
afterAll(()=>db.close())
beforeEach(async()=>{await db.exec(`begin; select set_config('test.droits','oui',true);
  insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at,status)
  values('${p1}','${ent}','${a}','2026-01-01',true,'remaining',500,1000,1000,now(),'active');`)})
afterEach(()=>db.exec('rollback'))
describe('établissement candidat avec garde et événement atomique',()=>{
  it('établit et débite une fois sans remise ni paiement',async()=>{
    const v=(await etablir(photo())).rows[0].v
    expect(v.etabli).toBe(true)
    await db.exec('savepoint essai')
    await expect(etablir(photo())).rejects.toThrow(/Période déjà couverte/)
    await db.exec('rollback to savepoint essai; release savepoint essai')
    const {rows:[r]}=await db.query('select remaining_balance,(select count(*)::int from encheck_pret_evenements_candidat) n,(select count(*)::int from employee_payslips) remis from employee_deductions where id=$1',[p1])
    expect(r).toEqual({remaining_balance:'500',n:1,remis:0})
  })
  it('utilise le brut non arrondi pour le plafond, sans inventer sa valeur',async()=>{
    await db.query('update employee_deductions set max_percentage_of_net=50 where id=$1',[p1])
    const p=photo()
    p.gross_salary=1001
    p.details.brut_non_arrondi=1000.5
    p.details.elements_paie_revision=2
    p.details.elements_paie_snapshot.recurringDeductions[0].max_percentage_of_net=50
    expect((await etablir(p)).rows[0].v.etabli).toBe(true)
    expect((await db.query('select remaining_balance from employee_deductions where id=$1',[p1])).rows[0].remaining_balance).toBe('500')
  })
  it('ne conserve ni bulletin ni débit si la retenue est périmée',async()=>{
    const p=photo();p.details.deductions[0].amount=400
    await db.exec('savepoint essai')
    await expect(etablir(p)).rejects.toThrow(/périmé ou incohérent/)
    await db.exec('rollback to savepoint essai; release savepoint essai')
    const {rows:[r]}=await db.query('select remaining_balance,(select count(*)::int from encheck_paie_bulletins_etablis) etablis,(select count(*)::int from encheck_pret_evenements_candidat) n from employee_deductions where id=$1',[p1])
    expect(r).toEqual({remaining_balance:'1000',etablis:0,n:0})
  })
})
