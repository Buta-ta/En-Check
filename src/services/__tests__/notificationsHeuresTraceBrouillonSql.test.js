import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ENT = '11111111-1111-4111-8111-111111111111'
const SUPER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const B = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
let db
async function role(id) { await db.exec('reset role'); await db.query("select set_config('app.admin',$1,false)",[id]); await db.exec('set role authenticated') }
async function trace() { return (await db.query('select * from public.encheck_notifications_pour_superadmin($1,100)',[ENT])).rows }
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.enterprises(id uuid primary key,name text);
    create table public.admins(id uuid primary key,user_id uuid,is_active boolean);
    create table public.admin_entreprises(admin_id uuid,enterprise_id uuid,is_active boolean, primary key(admin_id,enterprise_id));
    create table public.admin_permission_bindings(admin_id uuid primary key);
    create table public.encheck_notifications_entreprise(id uuid primary key default gen_random_uuid(),enterprise_id uuid,type text,titre text,gravite text,acte_id uuid,creee_le timestamptz default now());
    create table public.encheck_notifications_lues(notification_id uuid,admin_id uuid,primary key(notification_id,admin_id));
    create function public.current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('app.admin',true),'')::uuid $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select coalesce(current_setting('app.mfa',true),'oui')='oui' $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$ select public.current_admin_id()='${SUPER}'::uuid $$;
    insert into public.enterprises values ('${ENT}','Test');
    insert into public.admins values ('${SUPER}','${SUPER}',true),('${A}','${A}',true),('${B}','${B}',true);
    insert into public.admin_entreprises values ('${A}','${ENT}',true),('${B}','${ENT}',true);
  `)
  await db.exec(readFileSync('docs/diagnostics/brouillons/notifications_heures_trace.sql','utf8'))
})
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec("reset role; select set_config('app.mfa','oui',false); delete from public.encheck_notifications_lues; delete from public.encheck_notifications_entreprise; delete from public.admin_permission_bindings; update public.admins set is_active=true; update public.admin_entreprises set is_active=true;")
})
const notif = async () => (await db.query(`insert into public.encheck_notifications_entreprise(enterprise_id,type,titre,gravite) values($1,'heures_complementaires_en_attente','Heures à vérifier','attention') returning id`,[ENT])).rows[0].id

describe('trace privée des notifications', () => {
  it('compte seulement les lectures des destinataires actifs éligibles', async () => {
    const id = await notif()
    await db.query('insert into public.encheck_notifications_lues values($1,$2),($1,$3)',[id,A,SUPER])
    await role(SUPER); expect((await trace())[0]).toMatchObject({ lue_par: 1, administrateurs: 2, lu_par_tous: false })
    await db.exec('reset role'); await db.query('update public.admins set is_active=false where id=$1',[B])
    await role(SUPER); expect((await trace())[0]).toMatchObject({ lue_par: 1, administrateurs: 1, lu_par_tous: true })
  })
  it('ne prétend pas que zéro destinataire a lu la notification', async () => {
    await notif(); await db.exec('update public.admin_entreprises set is_active=false')
    await role(SUPER); expect((await trace())[0]).toMatchObject({ lue_par: 0, administrateurs: 0, lu_par_tous: false })
  })
  it('exclut les rôles personnalisés qui ne peuvent pas lire ce circuit', async () => {
    await notif(); await db.query('insert into public.admin_permission_bindings values($1)',[A])
    await role(SUPER); expect((await trace())[0]).toMatchObject({ lue_par: 0, administrateurs: 1, lu_par_tous: false })
  })
  it('refuse un administrateur ordinaire et une session sans MFA', async () => {
    await notif(); await role(A); await expect(trace()).rejects.toThrow(/réservée/i)
    await role(SUPER); await db.exec("select set_config('app.mfa','non',false)"); await expect(trace()).rejects.toThrow(/réservée/i)
  })
})
