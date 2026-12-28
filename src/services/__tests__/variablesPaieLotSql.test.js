import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import PayrollService from '../payrollService'
import TaxationService from '../taxationService'
import { PGlite } from '@electric-sql/pglite'
const sql = readFileSync('supabase/migrations/20261228234238_variables_paie_lot_atomique.sql', 'utf8')
let pg
const ent='00000000-0000-0000-0000-000000000001', emp='00000000-0000-0000-0000-000000000002', admin='00000000-0000-0000-0000-000000000003'
const req='00000000-0000-0000-0000-000000000004'
const call = (request, lines, entreprise=ent) => pg.query('select public.encheck_variables_paie_ajouter($1,$2,$3,$4,$5,$6) as result', [entreprise, '2026-10-01', '2026-10-31', request, 'Saisie', JSON.stringify(lines)])
const lines=[{employee_id:emp,nature:'gain',nom:'Prime',montant:1000},{employee_id:emp,nature:'retenue',nom:'Avance',montant:200}]
beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(`create role anon; create role authenticated; create function public.encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$select $1='employees' or coalesce(current_setting('test.allow_' || $2,true),'yes')='yes'$$; create function public.encheck_custom_role_id() returns uuid language sql as $$select null::uuid$$; create function public.current_admin_id() returns uuid language sql as $$select '${admin}'::uuid$$; create function public.encheck_admin_channel_allowed() returns boolean language sql as $$select true$$; create function public.encheck_mfa_access_allowed() returns boolean language sql as $$select true$$; create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql as $$select $1 = '${ent}'::uuid$$;
  create table public.employees(id uuid primary key, enterprise_id uuid, is_active boolean);
  create table public.payroll_imports(id uuid primary key,enterprise_id uuid,period_start date,period_end date,file_name text,raw_data jsonb,imported_by uuid);
  create table public.payroll_import_rows(id uuid,enterprise_id uuid,employee_id uuid,payroll_import_id uuid,is_valid boolean);
  create table public.payroll_bonuses(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,code text,name text,amount numeric(14,2),is_taxable boolean,is_subject_to_contributions boolean,reason text,created_by uuid);
  create table public.payroll_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,code text,name text,amount numeric(14,2),reason text,created_by uuid);
  insert into public.employees values('${emp}','${ent}',true); alter table public.employees enable row level security; alter table public.payroll_imports enable row level security; alter table public.payroll_import_rows enable row level security; alter table public.payroll_bonuses enable row level security; alter table public.payroll_deductions enable row level security;`)
  await pg.exec(`create function public.simuler_refus() returns trigger language plpgsql as $$ begin if new.name='RUPTURE' then raise exception 'refus simulé'; end if; return new; end $$; create trigger refuser_ligne before insert on public.payroll_deductions for each row execute function public.simuler_refus();`)
  await pg.exec(sql)
}, 20000)
afterAll(async () => pg?.close())
describe('lot de variables de paie transactionnel', () => {
  it('garde les imports historiques verrouillés et coordonne les salariés avant le contrôle des doublons', () => {
    const tables = sql.match(/\n\s*lock table ([\s\S]*?) in share mode;/i)?.[1] || ''
    expect(tables).toContain('public.payroll_imports')
    expect(tables).toContain('public.payroll_import_rows')
    expect(tables).not.toContain('public.payroll_bonuses')
    expect(tables).not.toContain('public.payroll_deductions')
    const verrou = sql.indexOf('pg_try_advisory_xact_lock')
    expect(verrou).toBeGreaterThan(0)
    expect(sql).toContain("'horaire-exception:'||p_entreprise::text||':'||v_emp::text")
    expect(verrou).toBeLessThan(sql.indexOf('if exists (select 1 from public.payroll_import_rows'))
    expect(verrou).toBeLessThan(sql.indexOf('insert into encheck_variables_prive.lots'))
  })

  it('enregistre gain et retenue dans les sources existantes et rejoue sans doublon', async () => {
    expect((await call(req, lines)).rows[0].result.rejeu).toBe(false)
    expect((await call(req, lines)).rows[0].result.rejeu).toBe(true)
    expect((await pg.query('select count(*)::int as n from public.payroll_bonuses')).rows[0].n).toBe(1)
    expect((await pg.query('select count(*)::int as n from public.payroll_deductions')).rows[0].n).toBe(1)
    await expect(call(req, [{...lines[0],montant:2000}])).rejects.toThrow()
  })
  it('les lignes créées sont consommées par le calcul existant une seule fois', async () => {
    const spy = vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [], totalEmployee: 0, totalEmployer: 0 }, tax: { totalTax: 0 }, config: { currency: 'XOF' } })
    try {
      const primes = (await pg.query('select * from public.payroll_bonuses')).rows
      const retenues = (await pg.query('select * from public.payroll_deductions')).rows
      const slip = await PayrollService.buildPayrollSlip({ employee: { id: emp, enterprise_id: ent }, profile: { salary_type: 'monthly', base_salary: 10000 }, settings: { use_imported_variables: false, include_overtime_in_payroll: false }, enCheckData: {}, periodStart: '2026-10-01', periodEnd: '2026-10-31', periodBonuses: primes, periodDeductions: retenues })
      expect(slip.grossSalary).toBe(11000)
      expect(slip.totalDeductions).toBe(200)
      expect(slip.netSalary).toBe(10800)
    } finally { spy.mockRestore() }
  })
  it('refuse entreprise, doublons et lot incorrect sans écriture partielle', async () => {
    await expect(call('00000000-0000-0000-0000-000000000005', lines, '00000000-0000-0000-0000-000000000099')).rejects.toThrow()
    await expect(call('00000000-0000-0000-0000-000000000006', lines)).rejects.toThrow()
    await expect(call('00000000-0000-0000-0000-000000000007', [{...lines[0],nom:'Autre'},{...lines[1],montant:-1}])).rejects.toThrow()
    expect((await pg.query('select count(*)::int as n from encheck_variables_prive.lots')).rows[0].n).toBe(1)
    expect((await pg.query('select count(*)::int as n from public.payroll_bonuses')).rows[0].n).toBe(1)
  })
  it('détecte un même salarié même si la casse de son UUID diffère', async () => {
    const mixed = 'abcdef00-0000-4000-8000-000000000001'
    const request = '00000000-0000-0000-0000-000000000012'
    await pg.query('insert into public.employees values($1,$2,true)', [mixed, ent])
    await expect(call(request, [
      { employee_id: mixed, nature: 'gain', nom: 'Prime', montant: 100 },
      { employee_id: mixed.toUpperCase(), nature: 'gain', nom: 'Prime', montant: 200 },
    ])).rejects.toThrow('éléments répétés')
    expect((await pg.query('select count(*)::int n from encheck_variables_prive.lots where id=$1', [request])).rows[0].n).toBe(0)
    expect((await pg.query('select count(*)::int n from public.payroll_bonuses where employee_id=$1', [mixed])).rows[0].n).toBe(0)
  })
  it('refuse avant écriture les montants qui seraient arrondis ou dépasseraient numeric(14,2)', async () => {
    const request = '00000000-0000-0000-0000-000000000014'
    for (const montant of [0.001, 1.005, 1000000000000]) {
      await expect(call(request,[{...lines[0],nom:'Précision',montant}])).rejects.toThrow('montant invalide')
      expect((await pg.query('select * from encheck_variables_prive.lots where id=$1',[request])).rows).toHaveLength(0)
    }
    await call(request,[{...lines[0],nom:'Précision',montant:999999999999.99}])
    expect((await pg.query('select amount from public.payroll_bonuses where name=$1',['Précision'])).rows[0].amount).toBe('999999999999.99')
    await pg.query('delete from public.payroll_bonuses where name=$1',['Précision'])
    await pg.query('delete from encheck_variables_prive.lots where id=$1',[request])
  })
  it('annule le premier insert et la trace si un trigger refuse la seconde ligne', async () => {
    const r='00000000-0000-0000-0000-000000000008'
    await expect(call(r, [{...lines[0],nom:'Autre'},{...lines[1],nom:'RUPTURE'}])).rejects.toThrow('refus simulé')
    expect((await pg.query('select count(*)::int as n from public.payroll_bonuses')).rows[0].n).toBe(1)
    expect((await pg.query('select count(*)::int as n from encheck_variables_prive.lots where id=$1',[r])).rows[0].n).toBe(0)
  })
  it('refuse toute ligne si le droit de lecture ou de création est absent', async () => {
    for (const action of ['read', 'create']) {
      const request = action === 'read' ? '00000000-0000-0000-0000-000000000011' : '00000000-0000-0000-0000-000000000013'
      await pg.query("select set_config($1,'no',false)", [`test.allow_${action}`])
      try { await expect(call(request,[{...lines[0],nom:'Non autorisé'}])).rejects.toThrow('non autorisé') }
      finally { await pg.query("select set_config($1,'yes',false)", [`test.allow_${action}`]) }
      expect((await pg.query('select count(*)::int as n from encheck_variables_prive.lots where id=$1',[request])).rows[0].n).toBe(0)
    }
  })
  it('refuse la saisie si un ancien import est présent pour le salarié', async () => {
    const importId='00000000-0000-0000-0000-000000000009'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values ($1,$2,$3,$4)', [importId,ent,'2026-10-01','2026-10-31'])
    // Reconstitue un import antérieur à l'installation de la garde.
    await pg.exec('alter table public.payroll_import_rows disable trigger encheck_variables_garde_ligne')
    try { await pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values ($1,$2,$3,true)', [ent,emp,importId]) }
    finally { await pg.exec('alter table public.payroll_import_rows enable trigger encheck_variables_garde_ligne') }
    await expect(call('00000000-0000-0000-0000-000000000010',[{...lines[0],nom:'Nouvelle prime'}])).rejects.toThrow('vérification préalable')
  })
})
