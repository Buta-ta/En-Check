import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const sql = readFileSync('supabase/migrations/20261206100116_abonnements_super_admin.sql', 'utf8')
let db
async function identity(role, session = true, mfa = true) {
  await db.exec('reset role')
  await db.query("select set_config('test.role', $1, false), set_config('test.session', $2, false), set_config('test.mfa', $3, false)", [role, String(session), String(mfa)])
  await db.exec('set role authenticated')
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role authenticated; create role anon;
    create table public.abonnements (enterprise_id text primary key, plan text, features_actives text[]);
    alter table public.abonnements enable row level security;
    grant select, insert, update, delete on public.abonnements to authenticated;
    create function public.is_super_admin() returns boolean language sql stable as $$select current_setting('test.role', true) = 'super' and current_setting('test.session', true) = 'true'$$;
    create policy abonnements_select_own on public.abonnements for select to authenticated using (enterprise_id = 'own');
    create policy abonnements_insert_own on public.abonnements for insert to authenticated with check (enterprise_id = 'own');
    create policy abonnements_update_own on public.abonnements for update to authenticated using (enterprise_id = 'own');
    create policy abonnements_delete_own on public.abonnements for delete to authenticated using (enterprise_id = 'own');
    create policy session_guard on public.abonnements as restrictive for all to authenticated using (current_setting('test.session', true) = 'true') with check (current_setting('test.session', true) = 'true');
    create policy mfa_guard on public.abonnements as restrictive for all to authenticated using (current_setting('test.mfa', true) = 'true') with check (current_setting('test.mfa', true) = 'true');
    insert into public.abonnements values ('own', 'gratuit', '{}'), ('other', 'gratuit', '{}');
  `)
  await db.exec(sql); await db.exec(sql)
}, 30000)
afterAll(async () => { await db?.close() })

describe('droits des abonnements', () => {
  it('permet au super-admin de lire sans rattachement et de changer un plan ou une option', async () => {
    await identity('super')
    expect((await db.query('select enterprise_id from abonnements order by enterprise_id')).rows).toHaveLength(2)
    expect((await db.query("update abonnements set plan='pro' where enterprise_id='other' returning plan")).rows[0].plan).toBe('pro')
    expect((await db.query("update abonnements set features_actives=array['predictions'] where enterprise_id='other' returning features_actives")).rows[0].features_actives).toEqual(['predictions'])
    expect((await db.query("insert into abonnements values ('new','gratuit',array['predictions']) returning enterprise_id")).rows[0].enterprise_id).toBe('new')
  })
  it('préserve la lecture liée à l’entreprise mais refuse toute écriture ordinaire', async () => {
    await identity('admin')
    expect((await db.query('select enterprise_id from abonnements')).rows).toEqual([{ enterprise_id: 'own' }])
    expect((await db.query("update abonnements set plan='pro' where enterprise_id='own' returning *")).rows).toHaveLength(0)
    expect((await db.query("delete from abonnements where enterprise_id='own' returning *")).rows).toHaveLength(0)
    await expect(db.query("insert into abonnements values ('else','gratuit','{}')")).rejects.toThrow(/row-level security/)
  })
  it('garde les contrôles de session et de second facteur', async () => {
    for (const [session, mfa] of [[false, true], [true, false]]) {
      await identity('super', session, mfa)
      expect((await db.query('select * from abonnements')).rows).toHaveLength(0)
      await expect(db.query("insert into abonnements values ('blocked','gratuit','{}')")).rejects.toThrow(/row-level security/)
    }
  })
  it('ne donne aucun droit anonyme', async () => {
    await db.exec('reset role; set role anon')
    await expect(db.query('select * from abonnements')).rejects.toThrow(/permission denied/)
  })
})
