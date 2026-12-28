import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

const ent = '11111111-1111-4111-8111-111111111111'
const autreEnt = '22222222-2222-4222-8222-222222222222'
const salarie = '33333333-3333-4333-8333-333333333333'
const rectification = '44444444-4444-4444-8444-444444444444'
const bulletin = '55555555-5555-4555-8555-555555555555'
const original = '66666666-6666-4666-8666-666666666666'

it('vérifie la fiche sous verrou lors des établissements et rectifications sans toucher à l’historique', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create table employees (id uuid, enterprise_id uuid, is_active boolean, salary_type text, salaire_base numeric, hourly_rate numeric, daily_rate numeric);
      create table encheck_paie_bulletins_etablis (enterprise_id uuid, employee_id uuid, photographie jsonb);
      create table encheck_paie_rectifications_demandes (rectification_id uuid, enterprise_id uuid, employee_id uuid, original_id uuid, period_start date, period_end date);
      create table employee_payslips (id uuid, enterprise_id uuid, employee_id uuid, is_rectification boolean, status text, details jsonb, original_payslip_id uuid, period_start date, period_end date);
      create table encheck_paie_rectifications_finalisees (rectification_id uuid, payslip_id uuid);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212331_paie_verifier_remuneration_serveur.sql', 'utf8'))
    await db.query('insert into employees values ($1,$2,true,$3,$4,null,null)', [salarie, ent, 'monthly', 200000])
    const photo = n => ({ details: { profile: { salary_type: 'monthly', base_salary: n } } })
    const etablir = (entreprise, employe, photographie) => db.query('insert into encheck_paie_bulletins_etablis values ($1,$2,$3)', [entreprise, employe, JSON.stringify(photographie)])
    await etablir(ent, salarie, photo(200000))
    await expect(etablir(ent, salarie, photo(249999))).rejects.toThrow(/modifiée depuis le calcul/)
    await expect(etablir(ent, salarie, { details: {} })).rejects.toThrow(/Rémunération à vérifier/)
    await expect(etablir(autreEnt, salarie, photo(200000))).rejects.toThrow(/Salarié indisponible/)
    await db.query('update employees set salaire_base=210000 where id=$1', [salarie])
    await expect(etablir(ent, salarie, photo(200000))).rejects.toThrow(/modifiée depuis le calcul/)
    expect((await db.query('select count(*)::int as n from encheck_paie_bulletins_etablis')).rows[0].n).toBe(1)
    await db.query("update employees set salary_type='hourly', hourly_rate=1500 where id=$1", [salarie])
    await etablir(ent, salarie, { details: { profile: { salary_type: 'hourly', hourly_rate: 1500 } } })
    await expect(etablir(ent, salarie, { details: { profile: { salary_type: 'hourly', hourly_rate: '1500' } } })).rejects.toThrow(/Rémunération à vérifier/)
    await db.query("update employees set salary_type='daily', daily_rate=null where id=$1", [salarie])
    await expect(etablir(ent, salarie, { details: { profile: { salary_type: 'daily', daily_rate: 8000 } } })).rejects.toThrow(/Rémunération à vérifier/)
    await db.query("update employees set salary_type='monthly' where id=$1", [salarie])
    await db.query("insert into encheck_paie_rectifications_demandes values ($1,$2,$3,$4,'2026-10-01','2026-10-31')", [rectification, ent, salarie, original])
    await db.query("insert into employee_payslips values ($1,$2,$3,false,'sent',$4,null,'2026-10-01','2026-10-31')", [original, ent, salarie, JSON.stringify(photo(200000).details)])
    const insererRectification = details => db.query("insert into employee_payslips values ($1,$2,$3,true,'established',$4,$5,'2026-10-01','2026-10-31')", [bulletin, ent, salarie, JSON.stringify(details), original])
    await expect(insererRectification(photo(210000).details)).rejects.toThrow(/historique différente/)
    await insererRectification(photo(200000).details)
    await expect(db.query('update employee_payslips set details=$1 where id=$2', [JSON.stringify(photo(210000).details), bulletin])).rejects.toThrow(/historique différente/)
    const finaliser = () => db.query('insert into encheck_paie_rectifications_finalisees values ($1,$2)', [rectification, bulletin])
    await finaliser()
    await db.query("update employee_payslips set details='{}' where id=$1", [original])
    await expect(finaliser()).rejects.toThrow(/historique manquante/)
    await expect(db.query("update employee_payslips set status='sent' where id=$1", [bulletin])).rejects.toThrow(/historique manquante/)
    await expect(insererRectification(photo(200000).details)).rejects.toThrow(/historique manquante/)
    const privileges = await db.query("select has_function_privilege('authenticated', 'public.encheck_paie_remuneration_verifier_prive(uuid,uuid,jsonb)', 'execute') as auth, has_function_privilege('anon', 'public.encheck_paie_remuneration_verifier_prive(uuid,uuid,jsonb)', 'execute') as anon")
    expect(privileges.rows[0]).toEqual({ auth: false, anon: false })
  } finally { await db.close() }
})
