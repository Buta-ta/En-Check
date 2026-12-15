import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
const mod = '30000000-0000-0000-0000-000000000001'
let db, hier, aujourdHui, demain
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key, timezone text);
    insert into enterprises values ('${ent}','Pacific/Kiritimati');`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261220140000_horaires_versions_fondation.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220210000_horaires_garde_insert_retroactif.sql', 'utf8'))
  const d = (await db.query(`select ((clock_timestamp() at time zone 'Pacific/Kiritimati')::date-1)::text as hier,
    (clock_timestamp() at time zone 'Pacific/Kiritimati')::date::text as aujourdhui,
    ((clock_timestamp() at time zone 'Pacific/Kiritimati')::date+1)::text as demain`)).rows[0]
  hier = d.hier; aujourdHui = d.aujourdhui; demain = d.demain
})
afterAll(async () => db.close())

const insertions = [
  ['modele', `insert into encheck_horaire_modele_version(enterprise_id,modele_id,effet_le,etat) values ($1,'${mod}',$2,'indisponible')`],
  ['general', `insert into encheck_horaire_general_version(enterprise_id,effet_le) values ($1,$2)`],
  ['affectation', `insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode) values ($1,'${emp}',$2,'aucun')`],
]
describe('protection des insertions de versions', () => {
  for (const [nom, sql] of insertions) {
    it(`refuse même à un rôle privilégié ${nom} hier et aujourd’hui dans le fuseau de l’entreprise`, async () => {
      for (const jour of [hier, aujourdHui]) await expect(db.query(sql,[ent,jour])).rejects.toThrow('date d’effet doit être future')
      await db.query(sql,[ent,demain])
    })
  }
  it('refuse une entreprise inconnue ou sans fuseau valide', async () => {
    const sql = insertions[1][1]
    await expect(db.query(sql,['10000000-0000-0000-0000-000000000002',demain])).rejects.toThrow('Fuseau')
    await db.exec(`update enterprises set timezone='Non/Valide' where id='${ent}'`)
    try { await expect(db.query(sql,[ent,demain])).rejects.toThrow('Fuseau') }
    finally { await db.exec(`update enterprises set timezone='Pacific/Kiritimati' where id='${ent}'`) }
  })
  it('prévoit une deuxième vérification différée et aucun accès client à la garde', async () => {
    const r = (await db.query(`select count(*)::int as n from pg_trigger where tgname like 'encheck_futur_commit_%' and tgdeferrable and tginitdeferred`)).rows[0]
    expect(r.n).toBe(3)
    const a = (await db.query(`select has_function_privilege('authenticated','public.encheck_horaire_interdire_insertion_passee()','execute') as auth,
      has_function_privilege('anon','public.encheck_horaire_interdire_insertion_passee()','execute') as anon`)).rows[0]
    expect(a).toEqual({auth:false, anon:false})
  })
})
