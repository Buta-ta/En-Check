import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migration = readFileSync(new URL('../../../supabase/migrations/20261201000001_employee_lecture_pointages.sql', import.meta.url), 'utf8')
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE TABLE public.employees(id uuid PRIMARY KEY, user_id uuid, enterprise_id uuid, employee_portal_enabled boolean, is_active boolean);
    CREATE TABLE public.attendances(id integer PRIMARY KEY, employee_id uuid, enterprise_id uuid, check_time timestamptz, check_type text);
    CREATE FUNCTION public.get_current_employee() RETURNS TABLE(employee_id uuid, enterprise_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT id, enterprise_id FROM public.employees WHERE user_id = auth.uid()
      AND employee_portal_enabled = true AND is_active IS NOT FALSE LIMIT 1
    $$;
    ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendances TO authenticated;
    CREATE POLICY encheck_scope_entreprise ON public.attendances FOR ALL TO authenticated USING (false) WITH CHECK (false);
    CREATE POLICY restriction_existing ON public.attendances AS RESTRICTIVE FOR SELECT TO authenticated USING (current_setting('test.allowed', true) = 'yes');
    INSERT INTO public.employees VALUES
      ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', true, true),
      ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', true, true),
      ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', false, true);
    INSERT INTO public.attendances VALUES
      (1,'10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',now(),'in'),
      (2,'10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001',now(),'in'),
      (3,'10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',now(),'in');
  `)
  await db.exec(migration)
  await db.exec(`SET ROLE authenticated; SELECT set_config('test.allowed', 'yes', false);`)
})
afterAll(async () => { await db?.close() })

async function connecter(uid) { await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid]) }

describe('Lecture des pointages du portail employé', () => {
  it('retourne uniquement les pointages de la personne dans son entreprise', async () => {
    await connecter('20000000-0000-0000-0000-000000000001')
    expect((await db.query('SELECT id FROM public.attendances ORDER BY id')).rows).toEqual([{ id: 1 }])
  })
  it('ne permet ni accès à un autre employé ni lecture sans portail actif', async () => {
    await connecter('20000000-0000-0000-0000-000000000002')
    expect((await db.query('SELECT id FROM public.attendances ORDER BY id')).rows).toEqual([{ id: 2 }])
    await connecter('20000000-0000-0000-0000-000000000003')
    expect((await db.query('SELECT id FROM public.attendances')).rows).toEqual([])
    await connecter('')
    expect((await db.query('SELECT id FROM public.attendances')).rows).toEqual([])
  })
  it('conserve les restrictions préexistantes et ne donne aucun droit de modification', async () => {
    await connecter('20000000-0000-0000-0000-000000000001')
    await db.exec("SELECT set_config('test.allowed', 'no', false)")
    expect((await db.query('SELECT id FROM public.attendances')).rows).toEqual([])
    await db.exec("SELECT set_config('test.allowed', 'yes', false)")
    expect((await db.query("UPDATE public.attendances SET check_type='out' RETURNING id")).rows).toEqual([])
    expect((await db.query('DELETE FROM public.attendances RETURNING id')).rows).toEqual([])
    await expect(db.query("INSERT INTO public.attendances VALUES (4,'10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',now(),'in')")).rejects.toThrow()
  })
})
