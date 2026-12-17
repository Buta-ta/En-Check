import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ent = '10000000-0000-0000-0000-000000000001'
const autreEnt = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const autreEmp = '20000000-0000-0000-0000-000000000002'
let db
const lire = (entreprise = ent, personnes = [emp], debut = '2027-01-05T00:00:00Z', fin = '2027-01-07T00:00:00Z') =>
  db.query('select encheck_pointages_pauses_photographie_privee($1,$2::uuid[],$3,$4) as r', [entreprise, personnes, debut, fin]).then(r => r.rows[0].r)

beforeEach(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table employees(id uuid primary key, enterprise_id uuid);
    create table attendances(id uuid primary key, employee_id uuid, enterprise_id uuid, check_time timestamptz, check_type text, anomalie text, is_auto_closed boolean, estimation_source_id uuid, estimation_validee_le timestamptz, estimation_remplacee_le timestamptz, secret text);
    create table encheck_pauses(id uuid primary key, employee_id uuid, enterprise_id uuid, jour date, debut timestamptz, fin timestamptz, duree_minutes int, statut text, source text, motif text, anomalie text, motif_fermeture text, secret text);
    insert into employees values ('${emp}','${ent}'), ('${autreEmp}','${autreEnt}');`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261221230000_pointages_pauses_photographie.sql', 'utf8'))
})
afterEach(async () => { await db?.close() })

describe('photographie privée des badges et pauses', () => {
  it('inclut les pauses chevauchant la fenêtre, même si leur jour civil est étranger, sans exposer les colonnes internes', async () => {
    await db.exec(`insert into attendances(id,enterprise_id,employee_id,check_time,check_type,secret) values
      ('30000000-0000-0000-0000-000000000001','${ent}','${emp}','2027-01-05 22:00Z','in','secret'),
      ('30000000-0000-0000-0000-000000000002','${ent}','${emp}','2027-01-06 05:00Z','out','secret'),
      ('30000000-0000-0000-0000-000000000003','${ent}','${emp}','2027-01-07 00:00Z','in','secret');
      insert into encheck_pauses(id,enterprise_id,employee_id,jour,debut,fin,statut,source,secret) values
      ('40000000-0000-0000-0000-000000000001','${ent}','${emp}','2026-12-01','2027-01-06 01:00Z','2027-01-06 01:30Z','reelle','pointee','secret'),
      ('40000000-0000-0000-0000-000000000002','${ent}','${emp}','2026-11-01','2027-01-04 01:00Z',null,'reelle','pointee','secret'),
      ('40000000-0000-0000-0000-000000000003','${ent}','${emp}','2026-11-01','2027-01-04 01:00Z','2027-01-04 02:00Z','reelle','pointee','secret');`)
    const r = await lire()
    expect(r.badges).toHaveLength(2)
    expect(r.pauses.map(p => p.id)).toEqual(['40000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001'])
    expect(JSON.stringify(r)).not.toContain('secret')
    expect(r.pauses[0].fin).toBeNull()
  })
  it('reste inaccessible aux rôles clients', async () => {
    const r = (await db.query(`select has_function_privilege('anon','encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz)','execute') a,
      has_function_privilege('authenticated','encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz)','execute') b`)).rows[0]
    expect(r).toEqual({ a: false, b: false })
    await db.exec('set role authenticated')
    await expect(lire()).rejects.toThrow(/permission denied/i)
  })
  it('refuse tout périmètre invalide, étranger, dupliqué ou trop large', async () => {
    await expect(lire(ent, [emp, autreEmp])).rejects.toThrow('Photographie indisponible')
    await expect(lire(ent, [emp, emp])).rejects.toThrow('Photographie indisponible')
    await expect(lire(ent, [])).rejects.toThrow('Photographie indisponible')
    await expect(lire(ent, [emp], '2027-01-01T00:00:00Z', '2027-04-01T00:00:00Z')).rejects.toThrow('Photographie indisponible')
    await expect(lire(ent, [emp], '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z')).rejects.toThrow('Photographie indisponible')
  })
  it('refuse une ligne inter-entreprises au lieu de la masquer', async () => {
    await db.exec(`insert into encheck_pauses(id,enterprise_id,employee_id,jour,debut,fin,statut,source) values
      ('40000000-0000-0000-0000-000000000001','${autreEnt}','${emp}','2027-01-05','2027-01-05 12:00Z','2027-01-05 13:00Z','reelle','pointee');`)
    await expect(lire()).rejects.toThrow('Photographie indisponible')
  })
  it('refuse une réponse trop volumineuse plutôt que la tronquer', async () => {
    await db.exec(`insert into attendances(id,enterprise_id,employee_id,check_time,check_type)
      select md5(n::text)::uuid,'${ent}','${emp}','2027-01-05 12:00Z'::timestamptz + n * interval '1 millisecond','in' from generate_series(1,10001) n`)
    await expect(lire()).rejects.toThrow('Photographie indisponible')
  })
})
