import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const ent = '10000000-0000-4000-8000-000000000001', emp = '20000000-0000-4000-8000-000000000001', id = '30000000-0000-4000-8000-000000000001'
let db
async function observe(table = 'payroll_bonuses') { return (await db.query(`select to_jsonb(t) as v from ${table} t where id=$1`, [id])).rows[0].v }
async function action(photo, action = 'modifier', nature = 'prime') {
  return db.query('select encheck_paie_element_ponctuel_modifier($1,$2,$3,$4,$5,$6,$7,$8) as v', [ent, emp, nature, action, photo, 'Nouveau', 1200, 'Test'])
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid,enterprise_id uuid);
    create table payroll_bonuses(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,updated_at timestamptz,cnss_rubrique text);
    create table payroll_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,employee_deduction_id uuid);
    create table employee_allowances(id uuid primary key, enterprise_id uuid, employee_id uuid, start_date date, end_date date, is_active boolean, calculation_type text, amount numeric, percentage numeric, updated_at timestamptz);
    create table employee_deductions(id uuid primary key, enterprise_id uuid, employee_id uuid, start_date date, end_date date, is_active boolean, calculation_type text, monthly_amount numeric, remaining_balance numeric, total_amount numeric, updated_at timestamptz, status text);
    create table employee_payslips(id uuid,enterprise_id uuid,employee_id uuid,period_start date,period_end date);
    create table encheck_planning_bulletin_periodes(enterprise_id uuid,employee_id uuid,period_start date,period_end date);
    create table encheck_paie_bulletins_etablis(enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb);
    create function current_admin_id() returns uuid language sql stable as $$ select case when current_setting('test.actor',true)='yes' then '${emp}'::uuid else null end $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.session',true)='yes' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select current_setting('test.mfa',true)='yes' $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p='${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select true $$;
    create function encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql stable as $$ select current_setting('test.permission',true)='yes' or position(a in current_setting('test.permission',true))>0 $$;
    insert into employees values ('${emp}','${ent}');`)
  await db.exec(readFileSync('supabase/migrations/20261228090000_fiche_paie_elements_ponctuels.sql','utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`select set_config('test.actor','yes',false),set_config('test.session','yes',false),set_config('test.mfa','yes',false),set_config('test.permission','yes',false);
    truncate employee_payslips, encheck_planning_bulletin_periodes, encheck_paie_bulletins_etablis, payroll_bonuses, payroll_deductions, employee_allowances, employee_deductions, encheck_paie_elements_journal, encheck_paie_elements_revisions;
    insert into payroll_bonuses values ('${id}','${ent}','${emp}','2026-10-01','2026-10-31','Prime',1000,'Initial','2026-01-01','autres');`)
})
describe('correction ponctuelle sous contrôle serveur', () => {
  it('modifie les seuls champs demandés, journalise et invalide les anciens aperçus', async () => {
    const ancien = await observe(); await action(ancien)
    const nouveau = await observe()
    expect(nouveau).toMatchObject({ name: 'Nouveau', amount: 1200, cnss_rubrique: 'autres', period_start: '2026-10-01' })
    expect((await db.query('select revision from encheck_paie_elements_revisions')).rows[0].revision).toBe(2)
    expect((await db.query('select avant,apres from encheck_paie_elements_journal')).rows[0]).toMatchObject({ avant: { amount: 1000 }, apres: { amount: 1200 } })
    const inserer = revision => db.query('insert into encheck_paie_bulletins_etablis values($1,$2,$3,$4,$5)', [ent, emp, '2026-11-01','2026-11-30', { details: { elements_paie_revision: revision } }])
    await expect(inserer(0)).rejects.toThrow(/recalculez/)
    await inserer(2)
  })
  it('invalide aussi les aperçus après une écriture par un ancien parcours', async () => {
    const avant = (await db.query('select revision from encheck_paie_elements_revisions')).rows[0].revision
    await db.query('update payroll_bonuses set amount=$1 where id=$2', [1500,id])
    const apres = (await db.query('select revision from encheck_paie_elements_revisions')).rows[0].revision
    expect(apres).toBe(avant + 1)
    await expect(db.query('insert into encheck_paie_bulletins_etablis values($1,$2,$3,$4,$5)',[ent,emp,'2026-11-01','2026-11-30',{details:{elements_paie_revision:avant}}])).rejects.toThrow(/recalculez/)
  })
  it('bloque les écritures directes héritées sur une période avec bulletin', async () => {
    const avant = await observe()
    await db.query('insert into employee_payslips values($1,$2,$3,$4,$5)',[id,ent,emp,'2026-10-01','2026-10-31'])
    await expect(db.query('update payroll_bonuses set amount=$1 where id=$2',[800,id])).rejects.toThrow(/bulletin ou une protection/)
    await expect(db.query('delete from payroll_bonuses where id=$1',[id])).rejects.toThrow(/bulletin ou une protection/)
    await expect(db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,ent,emp,'2026-10-01','2026-10-31','Retenue',700,null,null])).rejects.toThrow(/bulletin ou une protection/)
    expect(await observe()).toEqual(avant)
  })
  it('bloque aussi les anciennes modifications et suppressions des échéances liées à un prêt', async () => {
    await db.query('insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,status) values($1,$2,$3,$4,true,$5,1000,5000,12000,$6)',[emp,ent,emp,'2026-01-01','remaining','active'])
    await db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2026-10-01','2026-10-31','Échéance',700,null,emp,id])
    await expect(db.query('update payroll_deductions set amount=800 where id=$1',[id])).rejects.toThrow(/liée à un prêt/)
    await expect(db.query('delete from payroll_deductions where id=$1',[id])).rejects.toThrow(/liée à un prêt/)
    expect(await observe('payroll_deductions')).toMatchObject({ amount: 700, employee_deduction_id: emp })
  })
  it('refuse de déplacer une règle vers une autre personne', async () => {
    await expect(db.query('update payroll_bonuses set employee_id=$1 where id=$2',[id,id])).rejects.toThrow(/ne peut pas être remplacé/)
  })
  it('refuse une observation périmée ou les droits manquants', async () => {
    const ancien = await observe(); await action(ancien)
    await expect(action(ancien)).rejects.toThrow(/modifié/)
    await db.exec("select set_config('test.permission','no',false)")
    await expect(action(await observe())).rejects.toThrow(/non autorisé/)
    await db.exec("select set_config('test.mfa','no',false)")
    await expect(action(await observe())).rejects.toThrow(/Accès refusé/)
  })
  it('ne modifie ni ne supprime une période déjà protégée ou avec bulletin', async () => {
    const ancien = await observe()
    await db.query('insert into encheck_planning_bulletin_periodes values($1,$2,$3,$4)', [ent,emp,'2026-10-05','2026-10-06'])
    await expect(action(ancien,'supprimer')).rejects.toThrow(/protection couvre/)
    expect(await observe()).toEqual(ancien)
    await db.exec('delete from encheck_planning_bulletin_periodes')
    await db.query('insert into employee_payslips values($1,$2,$3,$4,$5)', [id,ent,emp,'2026-10-01','2026-10-31'])
    await expect(action(ancien)).rejects.toThrow(/bulletin ou une protection/)
  })
  it('refuse les valeurs d’action manquantes et les rôles anonymes', async () => {
    const photo = await observe()
    await expect(action(photo, null)).rejects.toThrow(/Action invalide/)
    await expect(action(photo, 'supprimer', null)).rejects.toThrow(/Action invalide/)
    const { rows: [roles] } = await db.query("select has_function_privilege('anon','public.encheck_paie_element_ponctuel_modifier(uuid,uuid,text,text,jsonb,text,numeric,text)','execute') as anon, has_function_privilege('authenticated','public.encheck_paie_element_ponctuel_modifier(uuid,uuid,text,text,jsonb,text,numeric,text)','execute') as auth")
    expect(roles).toEqual({ anon: false, auth: true })
    expect(await observe()).toEqual(photo)
  })
  it('refuse la suppression ou modification d’une retenue liée à un prêt', async () => {
    await db.query('insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,status) values($1,$2,$3,$4,true,$5,1000,5000,12000,$6)',[emp,ent,emp,'2026-01-01','remaining','active'])
    await db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2026-10-01','2026-10-31','Échéance',700,null,emp,id])
    const ligne = await observe('payroll_deductions')
    await expect(action(ligne,'supprimer','retenue')).rejects.toThrow(/liée à un prêt/)
    await expect(action(ligne,'modifier','retenue')).rejects.toThrow(/liée à un prêt/)
    expect(await observe('payroll_deductions')).toEqual(ligne)
  })
  it('supprime une retenue ponctuelle sans toucher aux prêts', async () => {
    await db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,ent,emp,'2026-10-01','2026-10-31','Retenue',700,null,null])
    await expect(db.query('update payroll_deductions set employee_deduction_id=$1 where id=$2',[emp,id])).rejects.toThrow(/ne peuvent pas être remplacés/)
    await expect(db.query('update payroll_deductions set encheck_cle_remboursement=$1 where id=$2',[emp,id])).rejects.toThrow(/ne peuvent pas être remplacés/)
    await action(await observe('payroll_deductions'),'supprimer','retenue')
    expect((await db.query('select count(*)::int n from payroll_deductions')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from payroll_bonuses')).rows[0].n).toBe(1)
  })
})

describe('règles récurrentes et prêts', () => {
  async function recurrente(table, action = 'modifier', montant = 1200) {
    const photo = await observe(table)
    const nature = table === 'employee_allowances' ? 'prime' : 'retenue'
    return db.query('select encheck_paie_regle_recurrente_modifier($1,$2,$3,$4,$5,$6) as v',[ent,emp,nature,action,photo,montant])
  }
  it('modifie une règle non utilisée et conserve les autres champs', async () => {
    await db.query('insert into employee_allowances(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,amount,percentage,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2027-01-01',null,true,'percentage',4000,10,'2026-01-01'])
    await recurrente('employee_allowances','modifier',15)
    expect(await observe('employee_allowances')).toMatchObject({ amount: 4000, percentage: 15, is_active: true })
    expect((await db.query('select nature,action from encheck_paie_elements_journal')).rows[0]).toEqual({ nature: 'recurrente_prime', action: 'modifier' })
  })
  it('conserve le solde du prêt lors du changement de mensualité et refuse sa suppression', async () => {
    await db.query('insert into employee_deductions(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,ent,emp,'2027-01-01',null,true,'remaining',1000,5000,12000,'2026-01-01'])
    await recurrente('employee_deductions','modifier',1500)
    expect(await observe('employee_deductions')).toMatchObject({ monthly_amount: 1500, remaining_balance: 5000, total_amount: 12000 })
    await expect(recurrente('employee_deductions','desactiver')).rejects.toThrow(/prêt ne peut pas être supprimé/)
  })
  it('refuse toute modification d’une règle couvrant un bulletin historique', async () => {
    await db.query('insert into employee_allowances(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,amount,percentage,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2026-01-01',null,true,'fixed',4000,0,'2026-01-01'])
    await db.query('insert into employee_payslips values($1,$2,$3,$4,$5)',[id,ent,emp,'2026-10-01','2026-10-31'])
    await expect(recurrente('employee_allowances')).rejects.toThrow(/bulletin ou une protection/)
    await expect(recurrente('employee_allowances','desactiver')).rejects.toThrow(/bulletin ou une protection/)
    expect(await observe('employee_allowances')).toMatchObject({ amount: 4000, is_active: true })
  })
  it('enregistre une échéance liée et met à jour le solde sans modifier le bulletin historique', async () => {
    await db.exec(`create function test_update_loan_balance() returns trigger language plpgsql as $$ begin
      update employee_deductions set remaining_balance=greatest(0,coalesce(remaining_balance,total_amount)-new.amount),
      status=case when greatest(0,coalesce(remaining_balance,total_amount)-new.amount)<=0 then 'completed' else status end,
      is_active=case when greatest(0,coalesce(remaining_balance,total_amount)-new.amount)<=0 then false else is_active end, updated_at=now()
      where id=new.employee_deduction_id; return new; end $$;
      create trigger test_solde after insert on payroll_deductions for each row when (new.employee_deduction_id is not null) execute function test_update_loan_balance();`)
    try {
      await db.query('insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at,status) values($1,$2,$3,$4,true,$5,1000,5000,12000,now(),$6)',[id,ent,emp,'2020-01-01','remaining','active'])
      await db.query('insert into employee_payslips values($1,$2,$3,$4,$5)',[id,ent,emp,'2020-02-01','2020-02-29'])
      await db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[emp,ent,emp,'2035-01-01','2035-01-31','Échéance',700,null,id,emp])
      expect((await db.query('select count(*)::int n from payroll_deductions')).rows[0].n).toBe(1)
      expect((await observe('employee_deductions')).remaining_balance).toBe(4300)
      await expect(db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ent,ent,emp,'2035-01-01','2035-01-31','Échéance',700,null,id,emp])).rejects.toThrow(/unique/)
      expect((await observe('employee_deductions')).remaining_balance).toBe(4300)
      await expect(db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ent,ent,emp,'2035-01-01','2035-01-31','Échéance',700,null,id,null])).rejects.toThrow(/Clé de remboursement manquante/)
      await expect(db.query('update employee_deductions set remaining_balance=500 where id=$1',[id])).rejects.toThrow(/bulletin ou une protection/)
      await expect(db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ent,ent,emp,'2035-02-01','2035-02-28','Échéance',5000,null,id,emp])).rejects.toThrow(/remboursement invalide/)
      await expect(db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ent,ent,ent,'2035-02-01','2035-02-28','Mauvais salarié',700,null,id,emp])).rejects.toThrow(/remboursement invalide/)
      expect((await observe('employee_deductions')).remaining_balance).toBe(4300)
      await db.query('insert into payroll_deductions values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ent,ent,emp,'2035-02-01','2035-02-28','Échéance finale',4300,null,id,ent])
      expect(await observe('employee_deductions')).toMatchObject({ remaining_balance: 0, status: 'completed', is_active: false })
    } finally {
      await db.exec('drop trigger test_solde on payroll_deductions; drop function test_update_loan_balance()')
    }
  })
  it('vérifie séparément les droits de modification et désactivation', async () => {
    await db.query('insert into employee_allowances(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,amount,percentage,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2027-01-01',null,true,'fixed',4000,0,'2026-01-01'])
    await db.exec("select set_config('test.permission','read update',false)")
    await expect(recurrente('employee_allowances','desactiver')).rejects.toThrow(/Désactivation non autorisée/)
    await recurrente('employee_allowances','modifier',4500)
    expect(await observe('employee_allowances')).toMatchObject({ amount: 4500, is_active: true })
  })
  it('arrête les prochaines échéances sans effacer l’historique ni le solde du prêt', async () => {
    await db.query('insert into employee_deductions(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,ent,emp,'2020-01-01',null,true,'remaining',1000,5000,12000,'2020-01-01'])
    await db.query('insert into employee_payslips values($1,$2,$3,$4,$5)',[id,ent,emp,'2020-02-01','2020-02-29'])
    const date = (await db.query("select to_char(date_trunc('month',current_date)+interval '2 months','YYYY-MM-DD') as d")).rows[0].d
    const resultat = await db.query('select encheck_paie_regle_arreter($1,$2,$3,$4,$5) as v',[ent,emp,'retenue',await observe('employee_deductions'),date])
    expect(resultat.rows[0].v.action).toBe('arreter')
    const ligne = await observe('employee_deductions')
    expect(ligne).toMatchObject({ encheck_arret_date: date, is_active: true, remaining_balance: 5000, total_amount: 12000 })
    await expect(db.query('update employee_deductions set end_date=null where id=$1',[id])).rejects.toThrow(/Dates de fin incohérentes/)
    expect((await db.query('select count(*)::int n from employee_payslips')).rows[0].n).toBe(1)
  })
  it('refuse un arrêt rétroactif ou une période future protégée', async () => {
    await db.query('insert into employee_allowances(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,amount,percentage,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2020-01-01',null,true,'fixed',4000,0,'2020-01-01'])
    const photo = await observe('employee_allowances')
    await expect(db.query('select encheck_paie_regle_arreter($1,$2,$3,$4,$5)',[ent,emp,'prime',photo,'2020-02-01'])).rejects.toThrow(/mois futur/)
    const date = (await db.query("select to_char(date_trunc('month',current_date)+interval '2 months','YYYY-MM-DD') as d")).rows[0].d
    await db.query('insert into encheck_planning_bulletin_periodes values($1,$2,$3,$4)',[ent,emp,date,date])
    await expect(db.query('select encheck_paie_regle_arreter($1,$2,$3,$4,$5)',[ent,emp,'prime',photo,date])).rejects.toThrow(/protection couvre/)
    expect(await observe('employee_allowances')).toEqual(photo)
  })
  it('désactive une règle jamais utilisée sans la supprimer', async () => {
    await db.query('insert into employee_allowances(id,enterprise_id,employee_id,start_date,end_date,is_active,calculation_type,amount,percentage,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,ent,emp,'2027-01-01',null,true,'fixed',4000,0,'2026-01-01'])
    await recurrente('employee_allowances','desactiver')
    expect(await observe('employee_allowances')).toMatchObject({ is_active: false, amount: 4000 })
  })
})
