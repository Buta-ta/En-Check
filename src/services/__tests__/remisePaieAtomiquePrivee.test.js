import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const a = '20000000-0000-0000-0000-000000000001'
const b = '20000000-0000-0000-0000-000000000002'
let db
const ligne = (id, plus = {}) => ({ enterprise_id: ent, employee_id: id, period_start: '2026-10-01', period_end: '2026-10-31', gross_salary: 100, net_salary: 80, currency: 'XOF', ...plus })
const appel = (lot, rectifier = true, enterprise = ent) => db.query('select encheck_paie_remettre_lot_prive($1,$2,$3) ids', [enterprise, lot, rectifier])
const echec = async promise => {
  await db.exec('savepoint essai')
  try { await promise(); throw new Error('Le lot aurait dû échouer') }
  catch (e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e }
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table employees(id uuid primary key,enterprise_id uuid not null);
    create table encheck_mode_pause_entreprise(enterprise_id uuid primary key,session_autorisee boolean not null default false,bascule_effectuee boolean not null default false);
    create table employee_payslips (
      id uuid primary key default gen_random_uuid(),enterprise_id uuid not null,employee_id uuid not null,
      period_start date not null,period_end date not null, gross_salary numeric check(gross_salary>=0),net_salary numeric,
      total_earnings numeric,total_deductions numeric,currency text,worked_days numeric,worked_hours numeric,overtime_hours numeric,
      overtime_amount numeric,absence_days numeric,taxable_income numeric,income_tax numeric,employee_contributions numeric,
      employer_contributions numeric,bonuses_total numeric,deductions_total numeric,details jsonb,sent_by uuid,sent_at timestamptz,status text,
      est_vivant boolean not null default true,is_rectification boolean not null default false,original_payslip_id uuid references employee_payslips(id),rectification_reason text,
      unique(enterprise_id,employee_id,period_start,period_end,est_vivant));
    create function current_admin_id() returns uuid language sql stable as $$ select case when current_setting('test.droits',true)='oui' then '${a}'::uuid end $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select $1='${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select true $$;
    insert into employees values('${a}','${ent}'),('${b}','${ent}');
    alter table employee_payslips enable row level security;
    grant select on employees to authenticated;
    grant select,insert,update on employee_payslips to authenticated;
    create policy lecture on employee_payslips for select to authenticated using (enterprise_id='${ent}'::uuid and coalesce(current_setting('test.masque',true),'non')<>'oui');
    create policy creation on employee_payslips for insert to authenticated with check (enterprise_id='${ent}'::uuid and coalesce(current_setting('test.insertion',true),'oui')='oui');
    create policy modification on employee_payslips for update to authenticated using (enterprise_id='${ent}'::uuid and coalesce(current_setting('test.modification',true),'oui')='oui') with check (enterprise_id='${ent}'::uuid);
  `)
  await db.exec(readFileSync('supabase/preparations/horaires/20261222000000_remise_paie_atomique_privee.sql','utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`begin; select set_config('test.droits','oui',true);
    select set_config('test.masque','non',true); select set_config('test.insertion','oui',true); select set_config('test.modification','oui',true);
    grant execute on function encheck_paie_verrou_historique_prive(uuid),encheck_paie_remettre_lot_prive(uuid,jsonb,boolean) to authenticated;
    set local role authenticated;`)
})
afterEach(() => db.exec('rollback'))

describe('prototype privé de remise atomique', () => {
  it('les droits clients ne sont jamais donnés par le SQL livré', async () => {
    await db.exec('reset role; revoke execute on function encheck_paie_verrou_historique_prive(uuid),encheck_paie_remettre_lot_prive(uuid,jsonb,boolean) from authenticated')
    const { rows } = await db.query("select has_function_privilege('anon','encheck_paie_remettre_lot_prive(uuid,jsonb,boolean)','execute') a, has_function_privilege('authenticated','encheck_paie_remettre_lot_prive(uuid,jsonb,boolean)','execute') b")
    expect(rows[0]).toEqual({ a: false, b: false })
  })
  it('insère et rectifie à côté de l’original sans le modifier autrement', async () => {
    expect((await appel([ligne(a)])).rows[0].ids).toEqual([a])
    const original = (await db.query('select * from employee_payslips')).rows[0]
    await appel([ligne(a,{ gross_salary: 120 })])
    const rows = (await db.query('select * from employee_payslips order by gross_salary')).rows
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ id: original.id, gross_salary: '100', est_vivant: false })
    expect(rows[1]).toMatchObject({ gross_salary: '120', est_vivant: true, is_rectification: true, original_payslip_id: original.id })
    expect((await echec(() => appel([ligne(a,{ gross_salary: 130 })]))).message).toMatch(/Rectification déjà présente/)
  })
  it('annule la libération et tout le lot si une insertion échoue après la première rectification', async () => {
    await appel([ligne(a),ligne(b)])
    const erreur = await echec(() => appel([ligne(a,{ gross_salary: 120 }),ligne(b,{ gross_salary: -1 })]))
    expect(erreur.message).toMatch(/check constraint/i)
    const rows = (await db.query('select gross_salary,est_vivant from employee_payslips order by employee_id')).rows
    expect(rows).toEqual([{ gross_salary: '100', est_vivant: true },{ gross_salary: '100', est_vivant: true }])
  })
  it('refuse occupation non confirmée, doublons, champs non prévus et autres entreprises', async () => {
    await appel([ligne(a)])
    expect((await echec(() => appel([ligne(a)],false))).message).toMatch(/occupée/)
    for (const lot of [[ligne(b),ligne(b)],[ligne(b,{ id:a })],[ligne(b,{ enterprise_id:autre })],[ligne(b,{ net_salary:'NaN' })]]) {
      expect((await echec(() => appel(lot))).message).toMatch(/Lot invalide|Doublon|invalide/)
    }
    expect((await echec(() => appel([ligne(a)],true,autre))).message).toMatch(/indisponible/)
  })
  it('ne contourne pas une RLS qui cache une ligne ou refuse la mise à jour', async () => {
    await appel([ligne(a)])
    await db.exec("select set_config('test.masque','oui',true)")
    expect((await echec(() => appel([ligne(a)]))).message).toMatch(/duplicate key/i)
    await db.exec("select set_config('test.masque','non',true); select set_config('test.modification','non',true)")
    // FOR UPDATE applique aussi la politique d'UPDATE : si l'occupant est
    // masqué, l'unicité empêche son remplacement sans l'avoir libéré.
    expect((await echec(() => appel([ligne(a)]))).message).toMatch(/duplicate key|refusée/i)
    const rows = (await db.query('select * from employee_payslips')).rows
    expect(rows).toHaveLength(1); expect(rows[0].est_vivant).toBe(true)
  })
  it('démontre que les anciennes écritures directes contournent encore cette fonction privée', async () => {
    await db.exec('reset role')
    await db.query('insert into encheck_mode_pause_entreprise values($1,true,true)',[ent])
    await db.exec('set local role authenticated')
    // Contre-exemple intentionnel : ne pas considérer cette seule RPC comme
    // une garde universelle tant que les autres chemins ne sont pas fermés.
    await db.query("insert into employee_payslips(enterprise_id,employee_id,period_start,period_end,gross_salary,net_salary,currency) values($1,$2,'2026-10-01','2026-10-31',100,80,'XOF')",[ent,a])
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(1)
  })
  it('la garde expérimentale bloque aussi les écritures directes après bascule', async () => {
    await appel([ligne(a)])
    await db.exec('reset role')
    const garde = readFileSync('supabase/preparations/horaires/20261222010000_paie_garde_ecritures_privee.sql','utf8').replace(/^begin;$/m,'').replace(/^commit;$/m,'')
    await db.exec(garde)
    await db.query('insert into encheck_mode_pause_entreprise values($1,true,true)',[ent])
    await db.exec('set local role authenticated')
    expect((await echec(() => db.query("update employee_payslips set status='paid' where employee_id=$1",[a]))).message).toMatch(/indisponible/)
    expect((await echec(() => db.query("insert into employee_payslips(enterprise_id,employee_id,period_start,period_end,gross_salary,net_salary,currency) values($1,$2,'2026-10-01','2026-10-31',100,80,'XOF')",[ent,b]))).message).toMatch(/indisponible/)
    const rows = (await db.query('select status from employee_payslips')).rows
    expect(rows).toEqual([{ status: 'sent' }])
  })
  it('refuse le chemin historique si autorisé ou basculé et refuse une identité absente', async () => {
    await db.exec('reset role')
    await db.query('insert into encheck_mode_pause_entreprise values($1,true,false)',[ent])
    await db.exec('set local role authenticated')
    expect((await echec(() => appel([ligne(a)]))).message).toMatch(/interdite/)
    await db.exec('reset role')
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false,bascule_effectuee=true where enterprise_id=$1',[ent])
    await db.exec('set local role authenticated')
    expect((await echec(() => appel([ligne(a)]))).message).toMatch(/interdite/)
    await db.exec("select set_config('test.droits','non',true)")
    expect((await echec(() => appel([ligne(a)]))).message).toMatch(/indisponible/)
  })
})
