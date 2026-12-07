import { beforeAll, afterAll, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db
const one = '11111111-1111-4111-8111-111111111111'
const two = '22222222-2222-4222-8222-222222222222'
const migration = readFileSync('supabase/migrations/20261207144159_suppression_historique_push.sql', 'utf8')

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.push_logs (id uuid primary key);
    alter table public.push_logs enable row level security;
    create function public.is_super_admin() returns boolean language sql stable as $$
      select coalesce(current_setting('test.super', true), '') = 'yes'
        and coalesce(current_setting('test.session', true), '') = 'valid'
    $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$
      select coalesce(current_setting('test.mfa', true), '') = 'valid'
    $$;
    create policy lecture on public.push_logs for select to authenticated using (true);
    create policy session_restrictive on public.push_logs as restrictive for all to authenticated
      using (coalesce(current_setting('test.session', true), '') = 'valid');
    create policy custom_restrictive on public.push_logs as restrictive for delete to authenticated
      using (coalesce(current_setting('test.custom', true), '') = 'valid');
    grant select on public.push_logs to authenticated;
    insert into public.push_logs values ('${one}'), ('${two}');
  `)
  await db.exec(migration)
  await db.exec(migration)
  await db.exec(readFileSync('supabase/migrations/20261207144322_suspension_suppression_push_deploiement.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/20261207144429_suppression_push_role_rls.sql', 'utf8'))
}, 30000)
afterAll(async () => { await db?.close() })

async function contexte(superAdmin, session, mfa, custom = 'valid') {
  await db.exec('reset role')
  for (const [key, value] of Object.entries({ super: superAdmin, session, mfa, custom })) {
    await db.query('select set_config($1, $2, false)', [`test.${key}`, value])
  }
  await db.exec('set role authenticated')
}

it('refuse les suppressions directes et l’accès anonyme', async () => {
  await db.exec('reset role')
  const { rows: [droits] } = await db.query(`select
    has_table_privilege('authenticated', 'public.push_logs', 'DELETE') as suppression,
    has_table_privilege('authenticated', 'public.push_logs', 'TRUNCATE') as truncate,
    has_table_privilege('anon', 'public.push_logs', 'DELETE') as anonyme,
    has_function_privilege('anon', 'public.encheck_supprimer_push_logs(uuid[])', 'EXECUTE') as rpc_anonyme`)
  expect(droits).toEqual({ suppression: false, truncate: false, anonyme: false, rpc_anonyme: false })
})

it('refuse admin ordinaire, session absente et MFA insatisfaite', async () => {
  for (const [superAdmin, session, mfa] of [['no', 'valid', 'valid'], ['yes', 'invalid', 'valid'], ['yes', 'valid', 'invalid']]) {
    await contexte(superAdmin, session, mfa)
    await expect(db.query('select public.encheck_supprimer_push_logs($1::uuid[])', [[one]])).rejects.toThrow('super-administrateur vérifié')
  }
})

it('préserve les gardes personnalisées et annonce zéro au lieu de faux succès', async () => {
  await contexte('yes', 'valid', 'valid', 'invalid')
  expect((await db.query('select public.encheck_supprimer_push_logs($1::uuid[]) as n', [[one]])).rows[0].n).toBe(0)
})

it('supprime exactement les identifiants demandés et limite la taille', async () => {
  await contexte('yes', 'valid', 'valid')
  await expect(db.query('delete from public.push_logs where id=$1', [two])).rejects.toThrow('permission denied')
  await expect(db.query('select public.encheck_supprimer_push_logs($1::uuid[])', [[]])).rejects.toThrow('entre 1 et 500')
  await expect(db.query('select public.encheck_supprimer_push_logs($1::uuid[])', [Array(501).fill(one)])).rejects.toThrow('entre 1 et 500')
  expect((await db.query('select public.encheck_supprimer_push_logs($1::uuid[]) as n', [[one]])).rows[0].n).toBe(1)
  expect((await db.query('select id from public.push_logs')).rows).toEqual([{ id: two }])
  expect((await db.query('select public.encheck_supprimer_push_logs($1::uuid[]) as n', [[one]])).rows[0].n).toBe(0)
})
