import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ENT = '11111111-1111-4111-8111-111111111111'
const PERIODE = '2026-03-01'
const SQL = readFileSync('docs/diagnostics/brouillons/notifications_heures_file.sql', 'utf8')
let db
const invalider = () => db.query('select public.encheck_heures_file_invalider($1,$2)', [ENT, PERIODE])
const reclamer = async () => (await db.query('select * from public.encheck_heures_file_reclamer(20)')).rows
const confirmer = async (t, heures = 7) => (await db.query('select public.encheck_heures_file_confirmer($1,$2,$3,$4,$5) as ok', [ENT, PERIODE, t.revision, t.jeton, heures])).rows[0].ok
const echouer = async (t) => (await db.query('select public.encheck_heures_file_echouer($1,$2,$3,$4) as ok', [ENT, PERIODE, t.revision, t.jeton])).rows[0].ok
const notifications = async () => (await db.query('select titre,corps from public.encheck_notifications_entreprise')).rows

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.enterprises (id uuid primary key);
    create table public.encheck_notifications_entreprise (id uuid primary key default gen_random_uuid(),
      enterprise_id uuid not null references public.enterprises(id), type text not null, titre text not null,
      corps text not null, gravite text not null);
    insert into public.enterprises values ('${ENT}');`)
  await db.exec(SQL)
})
afterAll(async () => { await db?.close() })
beforeEach(async () => { await db.exec('reset role; delete from public.encheck_notifications_heures_file; delete from public.encheck_notifications_entreprise') })

describe('file SQL préparatoire — pas un circuit complet', () => {
  it('ne crée aucun travail ni aucune notification rétroactive à l’installation', async () => {
    expect(await reclamer()).toEqual([])
    expect(await notifications()).toEqual([])
  })
  it('dépose une fois, ne redépose pas un total identique, puis notifie une nouvelle transition', async () => {
    await invalider(); let [t] = await reclamer()
    expect(await confirmer(t, 7)).toBe(true)
    expect(await confirmer(t, 7)).toBe(false)
    expect(await notifications()).toHaveLength(1)
    await invalider(); [t] = await reclamer(); expect(await confirmer(t, 7)).toBe(true)
    expect(await notifications()).toHaveLength(1)
    await invalider(); [t] = await reclamer(); expect(await confirmer(t, 0)).toBe(true)
    expect(await notifications()).toHaveLength(1)
    await invalider(); [t] = await reclamer(); expect(await confirmer(t, 7)).toBe(true)
    expect(await notifications()).toHaveLength(2)
  })
  it('refuse un résultat si une source a changé pendant le calcul', async () => {
    await invalider(); const [t] = await reclamer(); await invalider()
    expect(await confirmer(t)).toBe(false)
    expect(await echouer(t)).toBe(false)
    expect(await notifications()).toHaveLength(0)
    const [nouveau] = await reclamer()
    expect(Number(nouveau.revision)).toBeGreaterThan(Number(t.revision))
    expect(await confirmer(nouveau)).toBe(true)
  })
  it('récupère un bail expiré et rejette le jeton précédent', async () => {
    await invalider(); const [t] = await reclamer()
    await db.exec("update public.encheck_notifications_heures_file set bail_jusqua = now() - interval '1 second'")
    const [reprise] = await reclamer()
    expect(reprise.jeton).not.toBe(t.jeton)
    expect(await confirmer(t)).toBe(false)
    expect(await confirmer(reprise)).toBe(true)
    expect(await notifications()).toHaveLength(1)
  })
  it('retarde un échec et le reprend sans le confirmer comme une liste vide', async () => {
    await invalider(); const [t] = await reclamer(); expect(await echouer(t)).toBe(true)
    expect(await reclamer()).toEqual([])
    expect(await notifications()).toEqual([])
    await db.exec("update public.encheck_notifications_heures_file set prochaine_tentative = now() - interval '1 second'")
    const [repris] = await reclamer(); expect(await confirmer(repris)).toBe(true)
  })
  it('un dépôt impossible ne valide pas silencieusement le travail', async () => {
    await invalider(); const [t] = await reclamer()
    await db.exec("alter table public.encheck_notifications_entreprise add constraint refus_test check (false) not valid")
    await expect(confirmer(t)).rejects.toThrow()
    expect((await db.query('select statut from public.encheck_notifications_heures_file')).rows[0].statut).toBe('en_cours')
    await db.exec('alter table public.encheck_notifications_entreprise drop constraint refus_test')
    expect(await confirmer(t)).toBe(true)
  })
  it('limite les opérations de file au rôle de service sans accès direct aux tables', async () => {
    await db.exec('set role service_role')
    await expect(db.query('select * from public.encheck_notifications_heures_file')).rejects.toThrow(/permission denied/i)
    await invalider(); const [t] = await reclamer()
    expect(await confirmer(t, 7)).toBe(true)
    await db.exec('reset role')
    expect(await notifications()).toHaveLength(1)
  })
  it('refuse le total invalide et les appels applicatifs directs', async () => {
    await invalider(); const [t] = await reclamer()
    await expect(confirmer(t, -1)).rejects.toThrow(/total invalide/i)
    await db.exec('set role authenticated')
    await expect(invalider()).rejects.toThrow(/permission denied/i)
    await expect(reclamer()).rejects.toThrow(/permission denied/i)
    await expect(confirmer(t)).rejects.toThrow(/permission denied/i)
    await expect(db.query('select * from public.encheck_notifications_heures_file')).rejects.toThrow(/permission denied/i)
  })
})
