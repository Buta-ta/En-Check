import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const a = '20000000-0000-0000-0000-000000000001'
const b = '20000000-0000-0000-0000-000000000002'
let db
let compteurRequetes = 0
const nouvelleRequete = () => `50000000-0000-4000-8000-${String(++compteurRequetes).padStart(12, '0')}`
const ligne = (id, plus = {}) => ({ enterprise_id: ent, employee_id: id, period_start: '2026-10-01', period_end: '2026-10-31', gross_salary: 100, net_salary: 80, currency: 'XOF', ...plus })
const appel = (lot, rectifier = true, enterprise = ent, request = nouvelleRequete()) => db.query(
  'select public.encheck_paie_remettre_lot_v1($1,$2,$3,$4) ids', [enterprise, request, lot, rectifier],
)
const echec = async promise => {
  await db.exec('savepoint essai')
  try { await promise(); throw new Error('Le lot aurait dû échouer') }
  catch (e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e }
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.admin_permission_rpc_reviews(name text primary key,fingerprint text not null);
    create table employees(id uuid primary key,enterprise_id uuid not null);
    create table encheck_mode_pause_entreprise(enterprise_id uuid primary key,session_autorisee boolean not null default false,bascule_effectuee boolean not null default false);
    create table employee_payslips (
      id uuid primary key default gen_random_uuid(),enterprise_id uuid not null,employee_id uuid not null,
      period_start date not null,period_end date not null, gross_salary numeric check(gross_salary>=0),net_salary numeric,
      total_earnings numeric,total_deductions numeric,currency text,worked_days numeric,worked_hours numeric,overtime_hours numeric,
      overtime_amount numeric,absence_days numeric,taxable_income numeric,income_tax numeric,employee_contributions numeric,
      employer_contributions numeric,bonuses_total numeric,deductions_total numeric,details jsonb,sent_by uuid,sent_at timestamptz,status text,
      est_vivant boolean not null default true,is_rectification boolean not null default false,original_payslip_id uuid references employee_payslips(id),rectification_reason text,
      is_deleted boolean not null default false,deleted_at timestamptz,deleted_by uuid,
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
  for (const migration of [
    'supabase/migrations/20261220091827_remise_paie_atomique.sql',
    'supabase/migrations/20261220092114_paie_rpc_authenticated_execute.sql',
    'supabase/migrations/20261220092325_paie_rpc_authenticated_execute_role_handoff.sql',
    'supabase/migrations/20261220095442_paie_remise_heures_travaillees.sql',
  ]) await db.exec(readFileSync(migration, 'utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`begin; select set_config('test.droits','oui',true);
    select set_config('test.masque','non',true); select set_config('test.insertion','oui',true); select set_config('test.modification','oui',true);
    set local role authenticated;`)
})
afterEach(() => db.exec('rollback'))

describe('prototype privé de remise atomique', () => {
  it('expose les RPC Auth, pas les helpers capables de lire ou écrire le reçu privé', async () => {
    const { rows } = await db.query(`select
      has_function_privilege('anon','public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean)','execute') remise_anon,
      has_function_privilege('authenticated','public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean)','execute') remise_auth,
      has_function_privilege('authenticated','public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date)','execute') retrait_auth,
      has_function_privilege('authenticated','public.encheck_paie_verrou_historique_prive(uuid)','execute') verrou_auth,
      has_function_privilege('authenticated','public.encheck_paie_remise_requete_lire_prive(uuid,uuid)','execute') helper_lire_auth,
      has_function_privilege('authenticated','public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[])','execute') helper_ecrire_auth,
      has_function_privilege('encheck_paie_rpc_executor','public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[])','execute') helper_ecrire_rpc,
      pg_has_role('encheck_paie_rpc_executor','authenticated','MEMBER') rpc_member_auth,
      pg_has_role('authenticated','encheck_paie_rpc_executor','MEMBER') auth_member_rpc,
      (select rolbypassrls from pg_roles where rolname='encheck_paie_rpc_executor') rpc_bypassrls,
      (select rolcanlogin from pg_roles where rolname='encheck_paie_rpc_executor') rpc_canlogin,
      has_table_privilege('authenticated','public.encheck_paie_remise_requetes_privees','SELECT') lecture_table,
      has_table_privilege('authenticated','public.encheck_paie_remise_requetes_privees','INSERT') ecriture_table`)
    expect(rows[0]).toEqual({
      remise_anon: false, remise_auth: true, retrait_auth: true,
      verrou_auth: false, helper_lire_auth: false, helper_ecrire_auth: false,
      helper_ecrire_rpc: true, rpc_member_auth: true, auth_member_rpc: false,
      rpc_bypassrls: false, rpc_canlogin: false, lecture_table: false, ecriture_table: false,
    })
  })
  it('répertorie les deux points d’entrée pour le contrôle des rôles personnalisés', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(`select
      (select fingerprint=md5(pg_get_functiondef(p.oid))
         from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=r.name) valide,
      count(*) over()::int nombre
      from public.admin_permission_rpc_reviews r
      where r.name in ('encheck_paie_remettre_lot_v1','encheck_paie_bulletin_retirer_v1')
      order by r.name`)
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.valide && row.nombre === 2)).toBe(true)
  })
  it('un appel Auth direct au helper de reçu est refusé et ne peut pas fabriquer un faux succès', async () => {
    const request = nouvelleRequete()
    const erreur = await echec(() => db.query(
      'select public.encheck_paie_remise_requete_ecrire_prive($1,$2,$3,$4)',
      [ent, request, '0'.repeat(32), [a]],
    ))
    expect(erreur.message).toMatch(/permission denied|privilege/i)
    await db.exec('reset role')
    expect((await db.query('select count(*)::int n from encheck_paie_remise_requetes_privees')).rows[0].n).toBe(0)
    await db.exec('set local role authenticated')
    expect((await appel([ligne(a)], true, ent, request)).rows[0].ids).toEqual([a])
    await db.exec('reset role')
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(1)
  })
  it('insère et rectifie à côté de l’original sans le modifier autrement', async () => {
    expect((await appel([ligne(a, { worked_hours: 172.5 })])).rows[0].ids).toEqual([a])
    const original = (await db.query('select * from employee_payslips')).rows[0]
    expect(original.worked_hours).toBe('172.5')
    await appel([ligne(a,{ gross_salary: 120 })])
    const rows = (await db.query('select * from employee_payslips order by gross_salary')).rows
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ id: original.id, gross_salary: '100', est_vivant: false })
    expect(rows[1]).toMatchObject({ gross_salary: '120', est_vivant: true, is_rectification: true, original_payslip_id: original.id })
    expect((await echec(() => appel([ligne(a,{ gross_salary: 130 })]))).message).toMatch(/Rectification déjà présente/)
  })
  it('répète la même request_id sans nouvelle écriture et refuse un contenu réutilisé', async () => {
    const request = nouvelleRequete()
    const lot = [ligne(a)]
    const premiere = (await appel(lot, true, ent, request)).rows[0].ids
    const repetition = (await appel(lot, true, ent, request)).rows[0].ids
    expect(repetition).toEqual(premiere)
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(1)
    const erreur = await echec(() => appel([ligne(a, { gross_salary: 125 })], true, ent, request))
    expect(erreur.message).toMatch(/déjà été utilisée avec un autre contenu/)
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(1)
  })

  it('retire un bulletin par une RPC atomique et rend une répétition idempotente', async () => {
    await appel([ligne(a)])
    const retirer = () => db.query(
      'select public.encheck_paie_bulletin_retirer_v1($1,$2,$3::date,$4::date) data',
      [ent, a, '2026-10-01', '2026-10-31'],
    )
    expect((await retirer()).rows[0].data).toMatchObject({ retiree: true, deja_retiree: false })
    expect((await retirer()).rows[0].data).toMatchObject({ retiree: true, deja_retiree: true })
    const ligneRetiree = (await db.query('select is_deleted,deleted_by from employee_payslips')).rows[0]
    expect(ligneRetiree).toEqual({ is_deleted: true, deleted_by: a })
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
