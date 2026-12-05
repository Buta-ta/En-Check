import { it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

it('limite la configuration de congés à la session employé active sans ouvrir la paie', async () => {
  const db = new PGlite()
  const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222'
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create table employees(id uuid, enterprise_id uuid, portal boolean, active boolean);
      create table payroll_settings(enterprise_id uuid, leave_days_per_month numeric, annual_leave_cap integer, leave_carry_over boolean, leave_reference_date text, secret text);
      insert into employees values ('${a}','${a}',true,true),('${b}','${b}',true,true);
      insert into payroll_settings values ('${a}',2.5,30,true,'hire_date','secret-a'),('${b}',1.8,24,false,'hire_date','secret-b');
      create function get_current_employee() returns table(employee_id uuid,enterprise_id uuid) language sql stable security definer set search_path='' as $$ select e.id,e.enterprise_id from public.employees e where e.id=nullif(current_setting('test.employee',true),'')::uuid and e.portal and e.active $$;
      create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.channel',true),'ok') <> 'denied' $$;
      create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('test.mfa',true),'ok') <> 'denied' $$;
      revoke all on payroll_settings from public, anon, authenticated;
    `)
    const migration = readFileSync('supabase/migrations/20261202000001_employee_parametres_conges.sql','utf8')
    await db.exec(migration); await db.exec(migration)
    await db.exec('set role anon')
    await expect(db.query('select * from public.encheck_employee_leave_config()')).rejects.toThrow('permission denied')
    await db.exec(`reset role; set role authenticated; set test.employee='${a}'`)
    await expect(db.query('select * from payroll_settings')).rejects.toThrow('permission denied')
    let result = (await db.query('select * from public.encheck_employee_leave_config()')).rows
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ employee_id: a, enterprise_id: a, leave_days_per_month: '2.5', annual_leave_cap: 30, leave_carry_over: true })
    expect(result[0]).not.toHaveProperty('secret')
    await db.exec(`set test.employee='${b}'`)
    result = (await db.query('select * from public.encheck_employee_leave_config()')).rows
    expect(result).toHaveLength(1); expect(result[0].enterprise_id).toBe(b)
    await db.exec("set test.employee='';")
    expect((await db.query('select * from public.encheck_employee_leave_config()')).rows).toEqual([])
    await db.exec(`set test.employee='${a}'; set test.channel='denied';`)
    expect((await db.query('select * from public.encheck_employee_leave_config()')).rows).toEqual([])
    await db.exec("set test.channel='ok'; set test.mfa='denied';")
    expect((await db.query('select * from public.encheck_employee_leave_config()')).rows).toEqual([])
    await db.exec(`reset role; update employees set portal=false where id='${a}'; set role authenticated; set test.mfa='ok';`)
    expect((await db.query('select * from public.encheck_employee_leave_config()')).rows).toEqual([])
  } finally { await db.close() }
}, 30000)
