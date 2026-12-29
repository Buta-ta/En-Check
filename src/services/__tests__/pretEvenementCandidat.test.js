import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const ent = '10000000-0000-4000-8000-000000000001', emp = '20000000-0000-4000-8000-000000000001', pret = '30000000-0000-4000-8000-000000000001', evt = '40000000-0000-4000-8000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.employee_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,calculation_type text,remaining_balance numeric,total_amount numeric,status text,is_active boolean,updated_at timestamptz);`)
  await db.exec(readFileSync('supabase/preparations/paie-prets/evenement_remboursement_candidat.sql', 'utf8'))
})
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec('truncate public.encheck_pret_evenements_candidat, public.employee_deductions')
  await db.query("insert into public.employee_deductions values($1,$2,$3,'remaining',5000,5000,'active',true,now())", [pret, ent, emp])
})
const ecrire = (type, id, montant, entreprise = ent, employe = emp, origine = null) => db.query('select public.encheck_pret_evenement_candidat($1,$2,$3,$4,$5,$6,$7,$8,$9) as v', [entreprise, employe, pret, type, id, '2026-11-01','2026-11-30',montant,origine])
const solde = async () => (await db.query('select remaining_balance,status,is_active from public.employee_deductions where id=$1',[pret])).rows[0]
describe('candidat : journal atomique des prêts', () => {
  it('enregistre une seule fois un établissement répété et refuse une clé divergente', async () => {
    const premier = (await ecrire('etablissement',evt,1200)).rows[0].v
    const relance = (await ecrire('etablissement',evt,1200)).rows[0].v
    expect(premier).toMatchObject({ deja_enregistre: false, solde_avant: 5000, solde_apres: 3800 })
    expect(relance).toMatchObject({ id: premier.id, deja_enregistre: true, solde_avant: 5000, solde_apres: 3800 })
    await expect(ecrire('etablissement',evt,1300)).rejects.toThrow(/autres valeurs/)
    expect(await solde()).toMatchObject({ remaining_balance: '3800' })
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(1)
  })
  it('refuse deux établissements différents pour le même prêt et la même période', async () => {
    await ecrire('etablissement',evt,1200)
    await expect(ecrire('etablissement','50000000-0000-4000-8000-000000000001',1200)).rejects.toThrow(/occupe déjà cette période/)
    expect(await solde()).toMatchObject({ remaining_balance: '3800' })
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(1)
  })
  it('solde le prêt, puis rétablit le solde par une rectification distincte sans effacer les événements', async () => {
    const origine = (await ecrire('etablissement',evt,5000)).rows[0].v.id
    expect(await solde()).toMatchObject({ remaining_balance: '0', status: 'completed', is_active: false })
    await ecrire('rectification',evt,-1500,ent,emp,origine)
    expect(await solde()).toMatchObject({ remaining_balance: '1500', status: 'active', is_active: true })
    await ecrire('rectification',evt,-1500,ent,emp,origine)
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(2)
  })
  it('refuse les soldes impossibles et une entreprise ou personne différente sans écriture', async () => {
    await expect(ecrire('etablissement',evt,6000)).rejects.toThrow(/incompatible/)
    await expect(ecrire('annulation',evt,-1,ent,emp,evt)).rejects.toThrow(/original introuvable/)
    await expect(ecrire('etablissement',evt,500,emp,emp)).rejects.toThrow(/indisponible/)
    expect(await solde()).toMatchObject({ remaining_balance: '5000' })
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
  })
  it('relie les corrections à l’original et interdit un remboursement négatif ou une double annulation', async () => {
    const origine = (await ecrire('etablissement',evt,1200)).rows[0].v.id
    const rect = '50000000-0000-4000-8000-000000000001'
    const ann = '60000000-0000-4000-8000-000000000001'
    await expect(ecrire('rectification',rect,-1300,ent,emp,origine)).rejects.toThrow(/incompatible/)
    await ecrire('rectification',rect,-200,ent,emp,origine)
    await expect(ecrire('annulation',ann,-500,ent,emp,origine)).rejects.toThrow(/incompatible/)
    await ecrire('annulation',ann,-1000,ent,emp,origine)
    await ecrire('annulation',ann,-1000,ent,emp,origine)
    await expect(ecrire('rectification',ann,100,ent,emp,origine)).rejects.toThrow(/déjà annulé/)
    expect(await solde()).toMatchObject({ remaining_balance: '5000' })
    expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(3)
  })
  it('annule le journal si la mise à jour du solde est refusée', async () => {
    await db.exec(`create function public.test_refuser_solde() returns trigger language plpgsql as $$ begin raise exception 'solde verrouillé'; end $$;
      create trigger test_refuser_solde before update on public.employee_deductions for each row execute function public.test_refuser_solde();`)
    try {
      await expect(ecrire('etablissement',evt,500)).rejects.toThrow(/solde verrouillé/)
      expect(await solde()).toMatchObject({ remaining_balance: '5000' })
      expect((await db.query('select count(*)::int n from public.encheck_pret_evenements_candidat')).rows[0].n).toBe(0)
    } finally { await db.exec('drop trigger test_refuser_solde on public.employee_deductions; drop function public.test_refuser_solde()') }
  })
  it('empêche la modification et la suppression des événements', async () => {
    const original = (await ecrire('etablissement',evt,1200)).rows[0].v.id
    await expect(db.query('update public.encheck_pret_evenements_candidat set montant=200 where id=$1',[original])).rejects.toThrow(/ne peut pas être modifié/)
    await expect(db.query('delete from public.encheck_pret_evenements_candidat where id=$1',[original])).rejects.toThrow(/ne peut pas être modifié/)
    expect(await solde()).toMatchObject({ remaining_balance: '3800' })
  })
  it('ne donne aucun accès direct aux rôles clients', async () => {
    const { rows: [v] } = await db.query("select has_table_privilege('authenticated','public.encheck_pret_evenements_candidat','select') as table_ok,has_function_privilege('authenticated','public.encheck_pret_evenement_candidat(uuid,uuid,uuid,text,uuid,date,date,numeric,uuid)','execute') as fonction_ok")
    expect(v).toEqual({ table_ok: false, fonction_ok: false })
  })
})
