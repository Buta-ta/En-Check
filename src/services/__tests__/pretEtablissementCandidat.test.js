import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const ent='10000000-0000-4000-8000-000000000001', emp='20000000-0000-4000-8000-000000000001'
const p1='30000000-0000-4000-8000-000000000001', p2='30000000-0000-4000-8000-000000000002', evt='40000000-0000-4000-8000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.employee_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,calculation_type text,remaining_balance numeric,total_amount numeric,status text,is_active boolean,updated_at timestamptz,monthly_amount numeric,max_percentage_of_net numeric,start_date date,end_date date,encheck_arret_date date);
    create table public.payroll_deductions(enterprise_id uuid,employee_id uuid,employee_deduction_id uuid,period_start date,period_end date);`)
  for (const f of ['evenement_remboursement_candidat.sql','verification_montant_candidat.sql','raccordement_etablissement_candidat.sql']) await db.exec(readFileSync(`supabase/preparations/paie-prets/${f}`,'utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec('truncate public.encheck_pret_etablissement_rejeu_candidat, public.encheck_pret_evenements_candidat, public.employee_deductions, public.payroll_deductions')
  await db.query("insert into public.employee_deductions values($1,$3,$4,'remaining',1000,1000,'active',true,now(),600,null,'2026-01-01',null,null),($2,$3,$4,'remaining',500,500,'active',true,now(),500,null,'2026-01-01',null,null)",[p1,p2,ent,emp])
})
const lignes = [{ source:'recurring_deduction',deduction_id:p1,amount:600 },{ source:'recurring_deduction',deduction_id:p2,amount:500 }]
const photo = [{ id:p1,calculation_type:'remaining',monthly_amount:600,remaining_balance:1000,max_percentage_of_net:null },{ id:p2,calculation_type:'remaining',monthly_amount:500,remaining_balance:500,max_percentage_of_net:null }]
const etablir = (ls=lignes,ps=photo) => db.query('select public.encheck_pret_etablissement_candidat($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb) as v',[ent,emp,evt,'2026-11-01','2026-11-30',10000,JSON.stringify(ls),JSON.stringify(ps)])
const soldes = async () => (await db.query('select id,remaining_balance,status from public.employee_deductions order by id')).rows
describe('raccordement candidat dans une transaction simulée', () => {
  it('débite chaque prêt une fois et rejoue après solde et clôture', async () => {
    const premier = (await etablir()).rows[0].v
    const second = (await etablir()).rows[0].v
    expect(second).toEqual(premier)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'400',status:'active'},{id:p2,remaining_balance:'0',status:'completed'}])
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(2)
    await expect(etablir([{...lignes[0],amount:601},lignes[1]])).rejects.toThrow(/autre photographie/)
  })
  it('refuse une photographie incomplète, dupliquée ou un montant incorrect sans débiter aucun prêt', async () => {
    await expect(etablir(lignes,[photo[0]])).rejects.toThrow(/périmée ou incomplète/)
    await expect(etablir(lignes,[...photo,photo[0]])).rejects.toThrow(/périmée ou incomplète/)
    await expect(etablir([lignes[0],{...lignes[1],amount:400}])).rejects.toThrow(/périmé ou incohérent/)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'1000',status:'active'},{id:p2,remaining_balance:'500',status:'active'}])
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('refuse une photographie falsifiée même si la retenue affichée est correcte', async () => {
    await expect(etablir(lignes,[{...photo[0],monthly_amount:1},photo[1]])).rejects.toThrow(/Photographie du prêt périmée/)
    await expect(etablir(lignes,[photo[0],{...photo[1],remaining_balance:999}])).rejects.toThrow(/Photographie du prêt périmée/)
    await expect(etablir(lignes,[{...photo[0],max_percentage_of_net:90},photo[1]])).rejects.toThrow(/Photographie du prêt périmée/)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'1000',status:'active'},{id:p2,remaining_balance:'500',status:'active'}])
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('refuse une ligne de prêt inactif même absente de la photographie', async () => {
    await db.query('update public.employee_deductions set is_active=false where id=$1',[p2])
    await expect(etablir(lignes,[photo[0]])).rejects.toThrow(/ne correspond pas/)
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('interdit de modifier ou supprimer la photographie qui justifie le remboursement', async () => {
    await etablir()
    await expect(db.query('update encheck_pret_etablissement_rejeu_candidat set brut=2 where etablissement_id=$1',[evt])).rejects.toThrow(/ne peut pas être modifié/)
    await expect(db.query('delete from encheck_pret_etablissement_rejeu_candidat where etablissement_id=$1',[evt])).rejects.toThrow(/ne peut pas être modifié/)
  })
  it('refuse une période qui traverse un arrêt futur', async () => {
    await db.query("update public.employee_deductions set end_date='2026-11-14',encheck_arret_date='2026-11-15' where id=$1",[p1])
    await expect(etablir()).rejects.toThrow(/traverse l’arrêt/)
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('refuse une échéance déjà liée même si elle concerne le second prêt', async () => {
    await db.query("insert into public.payroll_deductions values($1,$2,$3,'2026-11-01','2026-11-30')",[ent,emp,p2])
    await expect(etablir()).rejects.toThrow(/rapprochement requis/)
    expect(await soldes()).toEqual([{id:p1,remaining_balance:'1000',status:'active'},{id:p2,remaining_balance:'500',status:'active'}])
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
})
