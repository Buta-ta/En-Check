import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const ent='10000000-0000-4000-8000-000000000001', emp='20000000-0000-4000-8000-000000000001', pret='30000000-0000-4000-8000-000000000001', evt='40000000-0000-4000-8000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid,enterprise_id uuid);
    create table payroll_bonuses(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,updated_at timestamptz,cnss_rubrique text);
    create table payroll_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,name text,amount numeric,reason text,employee_deduction_id uuid);
    create table employee_allowances(id uuid primary key,enterprise_id uuid,employee_id uuid,start_date date,end_date date,is_active boolean,calculation_type text,amount numeric,percentage numeric,updated_at timestamptz);
    create table employee_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,start_date date,end_date date,is_active boolean,calculation_type text,monthly_amount numeric,remaining_balance numeric,total_amount numeric,updated_at timestamptz,status text);
    create table employee_payslips(id uuid,enterprise_id uuid,employee_id uuid,period_start date,period_end date);
    create table encheck_planning_bulletin_periodes(enterprise_id uuid,employee_id uuid,period_start date,period_end date);
    create table encheck_paie_bulletins_etablis(enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb);
    create function current_admin_id() returns uuid language sql stable as $$select '${emp}'::uuid$$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$select true$$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$select p='${ent}'::uuid$$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$select null::uuid$$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$select true$$;
    create function encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql stable as $$select true$$;`)
  await db.exec(readFileSync('supabase/migrations/20261228090000_fiche_paie_elements_ponctuels.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/paie-prets/evenement_remboursement_candidat.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/paie-prets/garde_historique_candidat.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/paie-prets/ajustement_rectification_candidat.sql','utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec(`truncate employee_payslips,encheck_planning_bulletin_periodes,encheck_paie_bulletins_etablis,payroll_bonuses,payroll_deductions,employee_allowances,employee_deductions,encheck_paie_elements_journal,encheck_paie_elements_revisions,encheck_pret_ajustements_candidat,encheck_pret_evenements_candidat;
    insert into employee_deductions(id,enterprise_id,employee_id,start_date,is_active,calculation_type,monthly_amount,remaining_balance,total_amount,updated_at,status)
    values('${pret}','${ent}','${emp}','2026-01-01',true,'remaining',1000,5000,5000,now(),'active');
    insert into employee_payslips values('${evt}','${ent}','${emp}','2026-10-01','2026-10-31');`)
})
const ecrire = (type,source,montant,origine=null) => db.query('select encheck_pret_evenement_candidat($1,$2,$3,$4,$5,$6,$7,$8,$9) v',[ent,emp,pret,type,source,'2026-10-01','2026-10-31',montant,origine])
const lire = async () => (await db.query('select remaining_balance,status,is_active from employee_deductions where id=$1',[pret])).rows[0]
describe('candidat avec la vraie garde locale des éléments de paie', () => {
  it('ne change la garde existante que pour le contrôle de l’événement privé', () => {
    const source=readFileSync('supabase/migrations/20261228090000_fiche_paie_elements_ponctuels.sql','utf8')
    const debut=source.indexOf('create function public.encheck_paie_elements_maj_revision()')
    const fin=source.indexOf('revoke all on function public.encheck_paie_elements_maj_revision()',debut)
    const original=source.slice(debut,fin)
    const candidat=readFileSync('supabase/preparations/paie-prets/garde_historique_candidat.sql','utf8')
    const cdebut=candidat.indexOf('create or replace function public.encheck_paie_elements_maj_revision()')
    const cfin=candidat.indexOf('revoke all on function public.encheck_paie_elements_maj_revision()',cdebut)
    const prive=candidat.slice(cdebut,cfin).replace('create or replace function','create function')
      .replace(/ {2}-- Candidat : seule une écriture imbriquée[\s\S]*?(?= {2}if tg_table_name='payroll_deductions' and tg_op<>'INSERT')/,'')
    expect(prive).toBe(original)
  })

  it('autorise uniquement la variation qui correspond à un événement de la transaction', async () => {
    await expect(db.query('update employee_deductions set remaining_balance=3800 where id=$1',[pret])).rejects.toThrow(/bulletin ou une protection/)
    const origine=(await ecrire('etablissement',evt,1200)).rows[0].v.id
    expect(await lire()).toMatchObject({remaining_balance:'3800',status:'active'})
    await expect(db.query('update employee_deductions set remaining_balance=3700 where id=$1',[pret])).rejects.toThrow(/bulletin ou une protection/)
    await ecrire('rectification','50000000-0000-4000-8000-000000000001',-200,origine)
    expect(await lire()).toMatchObject({remaining_balance:'4000',status:'active'})
    expect((await db.query('select revision from encheck_paie_elements_revisions')).rows[0].revision).toBe(3)
  })
  it('refuse le changement de montant et de règle dans une mise à jour directe', async () => {
    await expect(db.query("update employee_deductions set remaining_balance=3800,monthly_amount=2000 where id=$1",[pret])).rejects.toThrow(/bulletin ou une protection/)
    expect(await lire()).toMatchObject({remaining_balance:'5000'})
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('refuse de réutiliser un événement déjà commité depuis un autre trigger', async () => {
    const origine=(await ecrire('etablissement',evt,1200)).rows[0].v.id
    await ecrire('rectification','50000000-0000-4000-8000-000000000001',-1200,origine)
    await db.exec(`create table essai_imbrication(id int);
      create function test_imbrication_ancienne() returns trigger language plpgsql security definer as $$ begin
        update employee_deductions set remaining_balance=3800 where id='${pret}'; return new; end $$;
      create trigger test_imbrication_ancienne after insert on essai_imbrication for each row execute function test_imbrication_ancienne();`)
    try {
      await expect(db.query('insert into essai_imbrication values(1)')).rejects.toThrow(/bulletin ou une protection/)
      expect(await lire()).toMatchObject({remaining_balance:'5000'})
    } finally { await db.exec('drop table essai_imbrication; drop function test_imbrication_ancienne()') }
  })
  it('compense par différence une rectification, puis une annulation, sans double écriture', async () => {
    const origine=(await ecrire('etablissement',evt,1200)).rows[0].v.id
    const idRect='50000000-0000-4000-8000-000000000001', idAnn='60000000-0000-4000-8000-000000000001'
    const ajuster=(type,id,cible) => db.query('select public.encheck_pret_ajuster_candidat($1,$2,$3,$4,$5,$6) v',[ent,emp,origine,type,id,cible])
    const premier=(await ajuster('rectification',idRect,800)).rows[0].v
    expect(premier).toMatchObject({ajuste:true,montant:800,evenement:{solde_avant:3800,solde_apres:4200}})
    expect((await ajuster('rectification',idRect,800)).rows[0].v).toEqual(premier)
    await expect(ajuster('rectification',idRect,700)).rejects.toThrow(/autre montant/)
    await ajuster('annulation',idAnn,0)
    await ajuster('annulation',idAnn,0)
    await expect(ajuster('rectification','70000000-0000-4000-8000-000000000001',500)).rejects.toThrow(/déjà annulé/)
    expect(await lire()).toMatchObject({remaining_balance:'5000'})
    expect((await db.query('select count(*)::int n from encheck_pret_evenements_candidat')).rows[0].n).toBe(3)
  })
  it('trace également une annulation sans delta et empêche une modification ultérieure', async () => {
    const origine=(await ecrire('etablissement',evt,1200)).rows[0].v.id
    const ajuster=(type,id,cible)=>db.query('select public.encheck_pret_ajuster_candidat($1,$2,$3,$4,$5,$6) v',[ent,emp,origine,type,id,cible])
    await ajuster('rectification','50000000-0000-4000-8000-000000000001',0)
    expect((await ajuster('annulation','60000000-0000-4000-8000-000000000001',0)).rows[0].v).toMatchObject({ajuste:false,montant:0})
    await expect(ajuster('rectification','70000000-0000-4000-8000-000000000001',500)).rejects.toThrow(/déjà annulé/)
    expect(await lire()).toMatchObject({remaining_balance:'5000'})
  })
  it('ne donne au client aucun droit de fabriquer un événement ou appeler le candidat', async () => {
    const {rows:[v]}=await db.query("select has_table_privilege('authenticated','public.encheck_pret_evenements_candidat','insert') as t,has_function_privilege('authenticated','public.encheck_pret_evenement_candidat(uuid,uuid,uuid,text,uuid,date,date,numeric,uuid)','execute') as f")
    expect(v).toEqual({t:false,f:false})
  })
})
