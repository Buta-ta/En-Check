import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('ferme le registre CNSS aux sessions anonymes, sans droit ou sans MFA', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create table public.cnss_declarations(id integer primary key, enterprise_id uuid not null);
      alter table public.cnss_declarations enable row level security;
      grant all on public.cnss_declarations to anon, authenticated;
      create function public.current_admin_id() returns uuid language sql as $$ select nullif(current_setting('test.admin',true),'')::uuid $$;
      create function public.encheck_mfa_access_allowed() returns boolean language sql as $$ select coalesce(current_setting('test.mfa',true),'no') = 'yes' $$;
      create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql as $$ select coalesce(current_setting('test.access',true),'no') = 'yes' $$;
      create function public.encheck_custom_role_id() returns uuid language sql as $$ select nullif(current_setting('test.custom',true),'')::uuid $$;
      create function public.encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$ select coalesce(current_setting('test.grant',true),'yes') = 'yes' $$;
      create policy cnss_declarations_read on public.cnss_declarations for select using (true);
      create policy cnss_declarations_create on public.cnss_declarations for insert with check (true);
      create policy cnss_declarations_update on public.cnss_declarations for update using (true);
      insert into public.cnss_declarations values (1,'11111111-1111-4111-8111-111111111111');
    `)
    await db.exec(readFileSync('supabase/migrations/20261220200000_cnss_declarations_acces.sql', 'utf8'))
    await db.exec('set role anon')
    await expect(db.query('select * from cnss_declarations')).rejects.toThrow(/permission denied/)
    await expect(db.exec("insert into cnss_declarations values (2,'11111111-1111-4111-8111-111111111111')")).rejects.toThrow(/permission denied/)
    await db.exec('reset role; set role authenticated')
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(0)
    await db.exec("select set_config('test.admin','22222222-2222-4222-8222-222222222222',false), set_config('test.mfa','yes',false)")
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(0)
    await db.exec("select set_config('test.access','yes',false), set_config('test.mfa','no',false)")
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(0)
    await db.exec("select set_config('test.mfa','yes',false)")
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(1)
    await expect(db.exec('truncate table cnss_declarations')).rejects.toThrow(/permission denied/)
    await expect(db.exec('delete from cnss_declarations where id=1')).rejects.toThrow(/permission denied/)
    expect((await db.query("update cnss_declarations set enterprise_id='11111111-1111-4111-8111-111111111111' where id=1 returning id")).rows).toHaveLength(1)
    await db.exec("select set_config('test.access','no',false), set_config('test.custom','33333333-3333-4333-8333-333333333333',false), set_config('test.grant','no',false)")
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(0)
    await db.exec("select set_config('test.grant','yes',false)")
    expect((await db.query('select * from cnss_declarations')).rows).toHaveLength(1)
    await db.exec("select set_config('test.grant','no',false)")
    await expect(db.exec("insert into cnss_declarations values (2,'11111111-1111-4111-8111-111111111111')")).rejects.toThrow(/row-level security/)
    expect((await db.query("update cnss_declarations set enterprise_id='11111111-1111-4111-8111-111111111111' where id=1 returning id")).rows).toHaveLength(0)
  } finally { await db.close() }
})
