import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent='10000000-0000-4000-8000-000000000001', a='20000000-0000-4000-8000-000000000001', b='20000000-0000-4000-8000-000000000002'
const p1='30000000-0000-4000-8000-000000000001', p2='30000000-0000-4000-8000-000000000002', req='50000000-0000-4000-8000-000000000001'
let db
const ligne = (employee,pret,amount=500) => ({enterprise_id:ent,employee_id:employee,period_start:'2026-10-01',period_end:'2026-10-31',gross_salary:10000,net_salary:9000,currency:'XOF',details:{brut_non_arrondi:10000,elements_paie_revision:1,elements_paie_snapshot:{recurringDeductions:[{id:pret,calculation_type:'remaining',monthly_amount:500,remaining_balance:1000,max_percentage_of_net:null}]},deductions:[{source:'recurring_deduction',deduction_id:pret,amount}]}})
const appel = (lot,request=req) => db.query('select public.encheck_paie_remettre_lot_pret_candidat_v1($1,$2,$3,$4) ids',[ent,request,lot,true])
const essai = async fn => { await db.exec('savepoint essai'); try { await fn(); await db.exec('release savepoint essai'); return null } catch(e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e } }
beforeAll(async () => {
  db=new PGlite()
  await db.exec(`create role anon; create role authenticated;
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
    create table encheck_paie_bulletins_etablis(enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb);
    create function current_admin_id() returns uuid language sql stable as $$select case when current_setting('test.droits',true)='oui' then '${a}'::uuid end$$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$select true$$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$select p='${ent}'::uuid$$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
    create function encheck_custom_has_permission(m text,x text,e uuid) returns boolean language sql stable as $$select true$$;
    create function encheck_custom_row_allowed(t text,x text,r jsonb) returns boolean language sql stable as $$select true$$;
    insert into employees values('${a}','${ent}'),('${b}','${ent}');
    alter table employee_payslips enable row level security;
    grant select on employees to authenticated; grant select,insert,update on employee_payslips to authenticated;
    create policy lecture on employee_payslips for select to authenticated using (enterprise_id='${ent}');
    create policy creation on employee_payslips for insert to authenticated with check (enterprise_id='${ent}');
    create policy modification on employee_payslips for update to authenticated using (enterprise_id='${ent}') with check (enterprise_id='${ent}');
    alter table employee_deductions enable row level security; grant select on employee_deductions to authenticated;
    create policy tout_masque on employee_deductions for select to authenticated using (false);`)
  for (const f of ['supabase/migrations/20261220091827_remise_paie_atomique.sql','supabase/migrations/20261220092114_paie_rpc_authenticated_execute.sql','supabase/migrations/20261220092325_paie_rpc_authenticated_execute_role_handoff.sql','supabase/migrations/20261220095442_paie_remise_heures_travaillees.sql','supabase/migrations/20261228090000_fiche_paie_elements_ponctuels.sql',...['evenement_remboursement_candidat.sql','garde_historique_candidat.sql','verification_montant_candidat.sql','raccordement_etablissement_candidat.sql','controle_rectification_candidat.sql','controle_remise_candidat.sql','ajustement_rectification_candidat.sql','rectification_calculee_candidat.sql','rectification_bulletin_candidat.sql','remise_lot_candidat.sql','retrait_rpc_candidat.sql'].map(f=>`supabase/preparations/paie-prets/${f}`)]) await db.exec(readFileSync(f,'utf8'))
})
afterAll(()=>db.close())
beforeEach(async()=>{
  await db.exec(`begin; select set_config('test.droits','oui',true);
    insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at,status)
    values('${p1}','${ent}','${a}','2026-01-01',true,'remaining',500,1000,1000,now(),'active'),('${p2}','${ent}','${b}','2026-01-01',true,'remaining',500,1000,1000,now(),'active');
    set local role authenticated;`)
})
afterEach(()=>db.exec('rollback'))
const voir = async()=>{await db.exec('reset role');return (await db.query('select id,remaining_balance from employee_deductions order by id')).rows}
describe('remise collective candidate basée sur la vraie RPC et la garde locale',()=>{
  it('envoie deux bulletins et débite une seule fois malgré la relance',async()=>{
    const lot=[ligne(a,p1),ligne(b,p2)]
    expect((await appel(lot)).rows[0].ids).toEqual([a,b])
    expect((await appel(lot)).rows[0].ids).toEqual([a,b])
    expect(await voir()).toEqual([{id:p1,remaining_balance:'500'},{id:p2,remaining_balance:'500'}])
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(2)
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(2)
  })
  it('annule tout le lot si le second prêt a un montant incorrect',async()=>{
    expect((await essai(()=>appel([ligne(a,p1),ligne(b,p2,400)]))).message).toMatch(/périmé ou incohérent/)
    expect(await voir()).toEqual([{id:p1,remaining_balance:'1000'},{id:p2,remaining_balance:'1000'}])
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('refuse une version périmée, puis une rectification de montant modifié',async()=>{
    const perime=ligne(a,p1);perime.details.elements_paie_revision=0
    expect((await essai(()=>appel([perime]))).message).toMatch(/recalculez/)
    await appel([ligne(a,p1)])
    expect((await essai(()=>appel([ligne(a,p1,400)],'50000000-0000-4000-8000-000000000002'))).message).toMatch(/périmé ou incohérent/)
    expect(await voir()).toEqual([{id:p1,remaining_balance:'500'},{id:p2,remaining_balance:'1000'}])
  })
  it('compense le prêt lorsque le brut rectifié change le plafond',async()=>{
    await db.exec('reset role')
    await db.query('update employee_deductions set max_percentage_of_net=5 where id=$1',[p1])
    await db.exec('set local role authenticated')
    const original=ligne(a,p1)
    original.details.elements_paie_revision=2
    original.details.elements_paie_snapshot.recurringDeductions[0].max_percentage_of_net=5
    await appel([original])
    const correction=structuredClone(original)
    correction.gross_salary=8000
    correction.details.brut_non_arrondi=8000
    correction.details.deductions[0].amount=400
    await appel([correction],'50000000-0000-4000-8000-000000000002')
    expect(await voir()).toEqual([{id:p1,remaining_balance:'600'},{id:p2,remaining_balance:'1000'}])
    expect((await db.query('select montant::int from encheck_pret_evenements_candidat order by cree_le')).rows.map(r=>r.montant)).toEqual([500,-100])
    await db.exec('set local role authenticated')
    await db.query("select encheck_paie_bulletin_retirer_pret_candidat_v1($1,$2,'2026-10-01','2026-10-31')",[ent,a])
    expect(await voir()).toEqual([{id:p1,remaining_balance:'1000'},{id:p2,remaining_balance:'1000'}])
    expect((await db.query('select montant::int from encheck_pret_evenements_candidat order by cree_le')).rows.map(r=>r.montant)).toEqual([500,-100,-400])
  })
  it('retire le bulletin et restitue le solde une seule fois',async()=>{
    await appel([ligne(a,p1)])
    const retirer=()=>db.query("select encheck_paie_bulletin_retirer_pret_candidat_v1($1,$2,'2026-10-01','2026-10-31') v",[ent,a])
    expect((await retirer()).rows[0].v.deja_retiree).toBe(false)
    expect((await retirer()).rows[0].v.deja_retiree).toBe(true)
    expect(await voir()).toEqual([{id:p1,remaining_balance:'1000'},{id:p2,remaining_balance:'1000'}])
    expect((await db.query('select montant::int from encheck_pret_evenements_candidat order by cree_le')).rows.map(r=>r.montant)).toEqual([500,-500])
  })
  it('rectifie le bulletin sans redébiter quand la retenue ne change pas',async()=>{
    await appel([ligne(a,p1)])
    await appel([ligne(a,p1)],'50000000-0000-4000-8000-000000000002')
    expect(await voir()).toEqual([{id:p1,remaining_balance:'500'},{id:p2,remaining_balance:'1000'}])
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(2)
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(1)
  })
})
