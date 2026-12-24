import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migration = readFileSync('supabase/migrations/20261222114153_cnss_validations_tracees.sql', 'utf8')
const delegation = readFileSync('supabase/migrations/20261223130000_cnss_validations_admin.sql', 'utf8')
const ent = '10000000-0000-0000-0000-000000000001'
const ent2 = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const orig = '30000000-0000-0000-0000-000000000001'
const rect = '30000000-0000-0000-0000-000000000002'
const acteur = '40000000-0000-0000-0000-000000000001'

async function base() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
        create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.mfa',true),'yes') = 'yes' $$;
    create table enterprises(id uuid primary key);
    create table employees(id uuid primary key, enterprise_id uuid);
    create table employee_payslips(id uuid primary key, enterprise_id uuid, employee_id uuid,
      period_start date, period_end date, is_deleted boolean, status text, sent_at timestamptz,
      version integer, gross_salary numeric, worked_days numeric, worked_hours numeric,
      is_rectification boolean, original_payslip_id uuid, details jsonb);
    insert into enterprises values ('${ent}'), ('${ent2}');
    insert into employees values ('${emp}', '${ent}');
    insert into employee_payslips values
      ('${orig}','${ent}','${emp}','2026-11-01','2026-11-30',false,'sent','2026-12-01T00:00:00Z',1,200000,22,160,false,null,'{"earnings":[{"amount":200000,"cnss_rubrique":"brut"}],"profile":{"salary_type":"monthly"}}'),
      ('${rect}','${ent}','${emp}','2026-11-01','2026-11-30',false,'sent','2026-12-01T00:00:00Z',2,220000,22,160,true,'${orig}','{"earnings":[{"amount":220000,"cnss_rubrique":"brut"}],"profile":{"salary_type":"monthly"}}');
    create function current_admin_id() returns uuid language sql stable as $$
      select nullif(current_setting('test.actor',true),'')::uuid $$;
    create function is_super_admin() returns boolean language sql stable as $$
      select coalesce(current_setting('test.super',true),'') = 'yes' $$;
    create function admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$
      select $1::text = coalesce(current_setting('test.enterprise',true),'') $$;
    create function encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql stable as $$
      select coalesce(current_setting('test.droit',true),'') = 'yes' $$;
  `)
  await db.exec(migration)
  await db.exec(`select set_config('test.actor','${acteur}',false), set_config('test.super','yes',false),
    set_config('test.enterprise','${ent}',false), set_config('test.droit','yes',false)`)
  return db
}

const valider = (db, { entreprise = ent, bulletin = rect, nature = 'rectification', valeur = null, valeurTexte = null, source = 'Contrôle des bulletins', version = 2, brut = 220000, jours = 22, heures = 160, gains = [{ amount: 220000, cnss_rubrique: 'brut' }], type = 'monthly', remise = '2026-12-01T00:00:00Z', confirmation = false } = {}) =>
  db.query('select encheck_cnss_enregistrer_validation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13::timestamptz,$14::boolean) as id', [entreprise, bulletin, nature, valeur, valeurTexte, source, version, brut, jours, heures, JSON.stringify(gains), type, remise, confirmation])

describe('validations CNSS tracées : SQL isolé', () => {
  it('conserve la validation et la source, sans modifier les bulletins', async () => {
    const db = await base()
    try {
      await db.exec('set role authenticated')
      await valider(db)
      await valider(db, { nature: 'heures', valeur: 152, confirmation: true, source: 'Registre signé du mois' })
      await valider(db, { nature: 'heures', valeur: 153, confirmation: true, source: 'Correction du registre' })
      await valider(db, { nature: 'profil', valeurTexte: 'daily', source: 'Contrat signé' })
      const { rows } = await db.query('select nature, numero_ordre, valeur, confirmation_employeur, source, auteur_id, original_id from cnss_validations_tracees order by nature, numero_ordre')
      expect(rows).toHaveLength(4)
      expect(rows[0]).toMatchObject({ nature: 'heures', numero_ordre: 1, valeur: '152', confirmation_employeur: true, auteur_id: acteur })
      expect(rows[1]).toMatchObject({ nature: 'heures', numero_ordre: 2, valeur: '153', auteur_id: acteur })
      expect(rows[2]).toMatchObject({ nature: 'profil', numero_ordre: 1, auteur_id: acteur })
      expect(rows[3]).toMatchObject({ nature: 'rectification', numero_ordre: 1, original_id: orig, auteur_id: acteur })
      await expect(db.exec("delete from cnss_validations_tracees")).rejects.toThrow()
      await expect(db.exec("insert into cnss_validations_tracees default values")).rejects.toThrow()
      await db.exec('reset role')
      await expect(db.exec('update cnss_validations_tracees set source = \'autre source\'')).rejects.toThrow(/modifiée ni supprimée/)
      const slips = await db.query('select id, gross_salary from employee_payslips order by id')
      expect(slips.rows.map(x => x.gross_salary)).toEqual(['200000', '220000'])
    } finally { await db.close() }
  })
  it('refuse accès non autorisé, données périmées et source ou quantité invalides', async () => {
    const db = await base()
    try {
      await db.exec('set role authenticated')
      await expect(valider(db, { entreprise: ent2 })).rejects.toThrow(/Accès refusé/)
      await expect(valider(db, { brut: 200000 })).rejects.toThrow(/modifié/)
      await expect(valider(db, { gains: [{ amount: 1 }] })).rejects.toThrow(/modifié/)
      await expect(valider(db, { type: 'hourly' })).rejects.toThrow(/modifié/)
      await expect(valider(db, { remise: '2026-12-02T00:00:00Z' })).rejects.toThrow(/modifié/)
      await expect(valider(db, { source: 'x' })).rejects.toThrow(/source invalide/)
      await expect(valider(db, { nature: 'heures', valeur: 152 })).rejects.toThrow(/Confirmation de régularisation/ )
      await expect(valider(db, { nature: 'heures', valeur: 160, confirmation: true })).rejects.toThrow(/Confirmation de régularisation/ )
      await expect(valider(db, { nature: 'heures', valeur: -1 })).rejects.toThrow(/quantité invalide/)
      await expect(valider(db, { nature: 'profil', valeurTexte: 'unknown' })).rejects.toThrow(/valeur|Valeur/)
      await expect(valider(db, { nature: 'profil' })).rejects.toThrow(/valeur|Valeur/)
      await db.exec("select set_config('test.mfa','no',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      expect((await db.query('select * from cnss_validations_tracees')).rows).toHaveLength(0)
      await db.exec("select set_config('test.mfa','yes',false)")
      await db.exec("select set_config('test.super','no',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      expect((await db.query('select * from cnss_validations_tracees')).rows).toHaveLength(0)
      await db.exec("select set_config('test.super','yes',false), set_config('test.droit','no',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
    } finally { await db.close() }
  })
  it('autorise admin et super-admin actifs dans leur entreprise avec MFA, et refuse les autres', async () => {
    const db = await base()
    try {
      await db.exec(`
        create table public.admins(id uuid primary key, role text, is_active boolean);
        insert into public.admins values ('${acteur}', 'admin', true);
        create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.canal',true),'yes') = 'yes' $$;
        create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select nullif(current_setting('test.role_custom',true),'')::uuid $$;
      `)
      await db.exec(delegation)
      await db.exec('set role authenticated')
      await valider(db)
      expect((await db.query('select * from cnss_validations_tracees')).rows).toHaveLength(1)
      await expect(valider(db, { entreprise: ent2 })).rejects.toThrow(/Accès refusé/)
      await db.exec("select set_config('test.mfa','no',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      expect((await db.query('select * from cnss_validations_tracees')).rows).toHaveLength(0)
      await db.exec("select set_config('test.mfa','yes',false), set_config('test.canal','no',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      await db.exec("select set_config('test.canal','yes',false), set_config('test.role_custom','50000000-0000-0000-0000-000000000001',false)")
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      await db.exec("select set_config('test.role_custom','',false); reset role; update admins set is_active=false")
      await db.exec('set role authenticated')
      await expect(valider(db)).rejects.toThrow(/Accès refusé/)
      await db.exec("reset role; update admins set is_active=true, role='super_admin'; set role authenticated")
      await valider(db)
      expect((await db.query('select * from cnss_validations_tracees')).rows).toHaveLength(2)
    } finally { await db.close() }
  })
  it('refuse une correction non remise ou un original incohérent', async () => {
    const db = await base()
    try {
      await db.exec(`update employee_payslips set status='draft' where id='${rect}'`)
      await expect(valider(db)).rejects.toThrow(/non remis/)
      await db.exec(`update employee_payslips set status='sent' where id='${rect}'; update employee_payslips set period_end='2026-11-29' where id='${orig}'`)
      await expect(valider(db)).rejects.toThrow(/Original inaccessible ou incohérent/)
    } finally { await db.close() }
  })
})
