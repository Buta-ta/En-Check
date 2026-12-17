import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const empAutre = '20000000-0000-0000-0000-000000000002'
const signature = 'public.encheck_photographie_admin_gardee_privee(uuid,uuid[],timestamptz,timestamptz)'
const sigPaie = 'public.encheck_calcul_snapshot_paie_privee(uuid,uuid[],date,date)'
let db
const lire = (entreprise = ent, personnes = [emp]) => db.query(`select ${signature.split('(')[0]}($1,$2::uuid[],'2027-01-05Z','2027-01-07Z') r`, [entreprise, personnes]).then(r => r.rows[0].r)
const flag = (cle, val) => db.query('select set_config($1,$2,false)', [`test.${cle}`, val])
beforeEach(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid primary key, enterprise_id uuid);
    create table enterprises(id uuid primary key, timezone text, module_planning boolean, country_code text);
    insert into enterprises values ('${ent}','UTC',true,'BJ'),('${autre}','UTC',true,'BJ');
    create table encheck_reglages_pointage(enterprise_id uuid,cle text,valeur jsonb,maj_le timestamptz);
    insert into encheck_reglages_pointage values
      (null,'appariement_heures','16','2027-01-01Z'), (null,'garde_max_heures','22','2027-01-01Z'),
      (null,'oubli_sortie_heures','12','2027-01-01Z'), (null,'seuil_rebond_secondes','60','2027-01-01Z');
    create table encheck_pays_config_versions(id uuid, country_code text, version text, effective_date date,
      tax_brackets jsonb, contributions jsonb, calculation_rules jsonb, currency text, source text, cree_le timestamptz);
    insert into encheck_pays_config_versions values ('50000000-0000-0000-0000-000000000001','BJ','1.0','1970-01-01','[]','[]','{}','XOF','test','2027-01-01Z');
    create table attendances(id uuid primary key, employee_id uuid, enterprise_id uuid, check_time timestamptz, check_type text);
    create table encheck_pauses(id uuid primary key, employee_id uuid, enterprise_id uuid, jour date, debut timestamptz, fin timestamptz, duree_minutes int, statut text, source text, motif text, anomalie text);
    insert into employees values ('${emp}','${ent}'), ('${empAutre}','${autre}');
    create function current_admin_id() returns uuid language sql stable as $$ select case when current_setting('test.identite',true)='true' then '${emp}'::uuid end $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.canal',true)='true' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select current_setting('test.mfa',true)='true' $$;
    create function admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select current_setting('test.entreprise',true)='true' and e='${ent}'::uuid $$;
    create function encheck_fiche_planning_autorise(e uuid,a text) returns boolean language sql stable as $$ select current_setting('test.planning',true)='true' and e='${ent}'::uuid and a='read' $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.custom',true)='true' then '${emp}'::uuid end $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select ((m='attendance' and current_setting('test.attendance',true)='true') or (m='payroll' and current_setting('test.payroll',true)='true')) and a='read' and e='${ent}'::uuid $$;
    create function encheck_semaine_transition_periode_interne(e uuid, p uuid, d date, f date) returns jsonb language sql stable as $$ select jsonb_build_object('etat','disponible','employee',p,'debut',d,'fin',f) $$;`)
  for (const fichier of ['20261221230000_pointages_pauses_photographie.sql', '20261221233000_photographie_admin_garde.sql']) {
    await db.exec(readFileSync(`supabase/preparations/horaires/${fichier}`, 'utf8'))
  }
  for (const k of ['identite', 'canal', 'mfa', 'entreprise', 'planning', 'custom', 'attendance', 'payroll']) await flag(k, 'true')
})
afterEach(async () => { await db?.close() })

describe('enveloppe privée de photographie administrateur', () => {
  it('ne donne aucun droit client et conserve la sécurité du propriétaire', async () => {
    expect((await db.query(`select has_function_privilege('anon','${signature}','execute') a, has_function_privilege('authenticated','${signature}','execute') b`)).rows[0]).toEqual({ a: false, b: false })
    const def = (await db.query(`select prosecdef, proconfig from pg_proc where oid='${signature}'::regprocedure`)).rows[0]
    expect(def.prosecdef).toBe(true)
    expect(def.proconfig).toContain('row_security=off')
    await db.exec('set role authenticated')
    await expect(lire()).rejects.toThrow(/permission denied/i)
  })
  it('ne laisse passer aucune identité ou autorisation partielle', async () => {
    // GRANT de test seulement : jamais accordé par le prototype.
    await db.exec(`grant execute on function ${signature} to authenticated; set role authenticated`)
    for (const cle of ['identite', 'canal', 'mfa', 'entreprise', 'planning', 'attendance']) {
      await flag(cle, 'false')
      await expect(lire()).rejects.toThrow('Photographie indisponible')
      await flag(cle, 'true')
    }
    await expect(lire(autre, [empAutre])).rejects.toThrow('Photographie indisponible')
    await expect(lire(ent, [emp, empAutre])).rejects.toThrow('Photographie indisponible')
    expect(await lire()).toMatchObject({ ok: true, enterprise_id: ent, usage: 'prototype_interne_non_payable', badges: [], pauses: [] })
  })
  it('regroupe données et versions de planning pour simulation, avec droit paie explicite', async () => {
    const appel = () => db.query(`select public.encheck_calcul_snapshot_paie_privee($1,$2::uuid[],'2027-01-05','2027-01-06') r`, [ent, [emp]]).then(r => r.rows[0].r)
    expect((await db.query(`select has_function_privilege('authenticated','${sigPaie}','execute') a`)).rows[0].a).toBe(false)
    await db.exec(`grant execute on function ${sigPaie} to authenticated; set role authenticated`)
    await flag('payroll', 'false')
    await expect(appel()).rejects.toThrow('Calcul indisponible')
    await flag('payroll', 'true')
    const r = await appel()
    expect(r).toMatchObject({ ok: true, usage: 'simulation_hors_paie', fuseau: 'UTC', sources_financieres: 'partielles_non_validees',
      seuils_pointage: { etat: 'configuration_actuelle_non_historisee' },
      configuration_pays: { pays: 'BJ', etat: 'couverture_passee_non_certifiee', versions: [{ version: '1.0', effective_date: '1970-01-01' }] },
      photographie: { enterprise_id: ent, badges: [], pauses: [] }, personnes: [{ employee_id: emp, lecture: { etat: 'disponible', employee: emp, debut: '2026-12-25', fin: '2027-01-17' } }] })
    expect(r.seuils_pointage.lignes).toHaveLength(4)
    expect(Date.parse(r.photographie.debut)).toBe(Date.parse('2026-12-27T00:00:00Z'))
    expect(Date.parse(r.photographie.fin_exclusive)).toBe(Date.parse('2027-01-16T00:00:00Z'))
    await flag('attendance', 'false')
    await expect(appel()).rejects.toThrow('Calcul indisponible')
  })
  it('observe les seuils propres et globaux et seulement les versions pays au plus tard à la fin', async () => {
    await db.query("insert into encheck_reglages_pointage values ($1,'appariement_heures','20','2027-01-06Z'),($2,'appariement_heures','99','2027-01-06Z')", [ent, autre])
    await db.exec(`insert into encheck_pays_config_versions values
      ('50000000-0000-0000-0000-000000000002','BJ','2.0','2027-02-01','[]','[]','{}','XOF','futur','2027-01-01Z'),
      ('50000000-0000-0000-0000-000000000003','XX','1.0','1970-01-01','[]','[]','{}','USD','autre','2027-01-01Z')`)
    const r = (await db.query("select encheck_calcul_snapshot_paie_privee($1,$2::uuid[],'2027-01-05','2027-01-06') r", [ent,[emp]])).rows[0].r
    expect(r.seuils_pointage.lignes.filter(l => l.cle === 'appariement_heures').map(l => [l.enterprise_id, l.valeur])).toEqual([[null, 16],[ent, 20]])
    expect(r.configuration_pays.versions.map(v => v.version)).toEqual(['1.0'])
    expect(r.configuration_pays.etat).toBe('couverture_passee_non_certifiee')
    await db.exec("delete from encheck_reglages_pointage where cle='garde_max_heures'")
    const sans = (await db.query("select encheck_calcul_snapshot_paie_privee($1,$2::uuid[],'2027-01-05','2027-01-06') r", [ent,[emp]])).rows[0].r
    expect(sans.seuils_pointage.lignes.some(l => l.cle === 'garde_max_heures')).toBe(false)
  })
  it('refuse un fuseau absent, une trop grande période et les personnes étrangères', async () => {
    const appel = (personnes, d, f) => db.query('select public.encheck_calcul_snapshot_paie_privee($1,$2::uuid[],$3,$4)', [ent, personnes, d, f])
    await expect(appel([emp], '2027-01-01', '2027-02-01')).rejects.toThrow('Calcul indisponible')
    await expect(appel([emp, empAutre], '2027-01-05', '2027-01-06')).rejects.toThrow('Photographie indisponible')
    await db.query('update enterprises set timezone=$1 where id=$2', ['Fuseau/Inexistant', ent])
    await expect(appel([emp], '2027-01-05', '2027-01-06')).rejects.toThrow('Calcul indisponible')
  })
  it('refuse les données étrangères et conserve les pauses quand le propriétaire peut lire la table', async () => {
    await db.exec(`insert into encheck_pauses values ('40000000-0000-0000-0000-000000000001','${emp}','${ent}','2027-01-06','2027-01-06 01:00Z','2027-01-06 01:30Z',30,'reelle','pointee',null,null);
      alter table encheck_pauses enable row level security;
      create policy aucune_pause on encheck_pauses for select to authenticated using (false);
      grant execute on function ${signature} to authenticated; set role authenticated;`)
    const photo = await lire()
    expect(photo.pauses).toHaveLength(1)
    expect(photo.pauses[0].employee_id).toBe(emp)
  })
})
