import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
let db
const planifier = async () => (await db.query('select public.encheck_heures_planifier() as n')).rows[0].n
const file = async () => (await db.query('select enterprise_id,periode::text as periode,revision,statut,jeton from public.encheck_notifications_heures_file order by enterprise_id,periode')).rows
const pret = async () => {
  await planifier()
  await db.exec("update public.encheck_notifications_heures_file set statut='termine',dernier_succes=clock_timestamp()")
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.enterprises(id uuid primary key, timezone text, is_active boolean);
    create table public.encheck_notifications_entreprise(id uuid primary key default gen_random_uuid(), enterprise_id uuid, type text, titre text, corps text, gravite text);
    create table public.employees(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.attendances(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.employee_payroll_profiles(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.payroll_settings(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.encheck_reglages_pointage(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.public_holidays(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.enterprise_holiday_overrides(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    create table public.encheck_taux_heures_complementaires(id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    insert into public.enterprises values ('${A}','UTC',true),('${B}','UTC',true);`)
  for (const f of ['notifications_heures_file.sql','notifications_heures_declencheurs.sql']) await db.exec(readFileSync(`docs/diagnostics/brouillons/${f}`, 'utf8'))
})
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec("reset role; delete from public.encheck_notifications_heures_file; delete from public.attendances; delete from public.public_holidays; update public.enterprises set timezone='UTC',is_active=true")
})

describe('déclencheurs préparatoires des recalculs', () => {
  it('planifie uniquement le mois courant, de manière idempotente, sans historique', async () => {
    expect(await planifier()).toBe(2); expect(await planifier()).toBe(0)
    const lignes = await file(); expect(lignes).toHaveLength(2)
    const p = (await db.query("select date_trunc('month',clock_timestamp() at time zone 'UTC')::date::text as p")).rows[0].p
    expect(lignes.every((l) => String(l.periode).slice(0,10) === p)).toBe(true)
  })
  it('invalide seulement les périodes déjà connues de l’entreprise affectée', async () => {
    await pret()
    await db.query('insert into public.attendances(enterprise_id) values ($1)', [A])
    const lignes = await file()
    expect(lignes.find((l) => l.enterprise_id === A).statut).toBe('attente')
    expect(lignes.find((l) => l.enterprise_id === B).statut).toBe('termine')
  })
  it('invalide ancien et nouveau périmètre si une ligne est déplacée', async () => {
    const id = (await db.query('insert into public.attendances(enterprise_id) values ($1) returning id', [A])).rows[0].id
    await pret(); await db.query('update public.attendances set enterprise_id=$1 where id=$2', [B,id])
    expect((await file()).every((l) => l.statut === 'attente')).toBe(true)
  })
  it('une source globale invalide toutes les entreprises', async () => {
    await pret(); await db.exec('insert into public.public_holidays(enterprise_id) values (null)')
    expect((await file()).every((l) => l.statut === 'attente')).toBe(true)
  })
  it('un bail en cours est révoqué immédiatement par une mutation', async () => {
    await planifier(); const [t] = (await db.query('select * from public.encheck_heures_file_reclamer(1)')).rows
    await db.query('insert into public.attendances(enterprise_id) values ($1)', [t.enterprise_id])
    const r = await db.query('select public.encheck_heures_file_confirmer($1,$2,$3,$4,7) as ok', [t.enterprise_id,t.periode,t.revision,t.jeton])
    expect(r.rows[0].ok).toBe(false)
  })
  it('redemande un calcul ancien mais pas un calcul encore frais', async () => {
    await pret(); expect(await planifier()).toBe(0)
    await db.exec("update public.encheck_notifications_heures_file set dernier_succes=clock_timestamp() - interval '6 minutes'")
    expect(await planifier()).toBe(2)
    expect((await file()).every((l) => l.statut === 'attente')).toBe(true)
  })
  it('ignore les fuseaux erronés et refuse les appels applicatifs', async () => {
    await db.query("update public.enterprises set timezone='Invalide/Fuseau' where id=$1", [A])
    expect(await planifier()).toBe(1)
    await db.exec('set role authenticated'); await expect(planifier()).rejects.toThrow(/permission denied/i)
  })
})
