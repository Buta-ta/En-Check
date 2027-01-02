import { describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { traiterRappel } from './livraison-candidat.js'

const source = readFileSync('supabase/preparations/rappels-accident/stockage-candidat.sql', 'utf8')
const stockage = readFileSync('supabase/migrations/20270101141338_rappels_accident_stockage_desactive.sql', 'utf8')
const interfaceSql = readFileSync('supabase/migrations/20270102104830_rappels_accident_rpc_interface_desactivees.sql', 'utf8')
const ent = '00000000-0000-0000-0000-000000000001'
const accident = '00000000-0000-0000-0000-000000000002'
const admin1 = '00000000-0000-0000-0000-000000000003'
const admin2 = '00000000-0000-0000-0000-000000000004'

describe('stockage candidat hors migrations', () => {
  it('bloque toute application accidentelle', () => {
    expect(source).toContain("RAISE EXCEPTION 'Prototype rappel accident interdit")
  })
  it('refuse les RPC si le stockage est absent', async () => {
    const db = new PGlite()
    try {
      const rpcSansGarde = source.replace(/-- DEBUT_GARDE_PROTOTYPE[\s\S]*?-- FIN_GARDE_PROTOTYPE/, '')
      await expect(db.exec(rpcSansGarde)).rejects.toThrow('Stockage des rappels absent')
    } finally { await db.close() }
  })
  it('isole le créateur et réserve une échéance au plus une fois', async () => {
    const db = new PGlite()
    try {
      await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create table enterprises(id uuid primary key, country_code text, is_active boolean);
        create schema auth;
        create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,updated_at timestamptz,banned_until timestamptz);
        create table admins(id uuid primary key, is_active boolean, role text,user_id uuid,alertes_email boolean);
        create table admin_account_events(id bigint generated always as identity primary key,target_id uuid);
        create table admin_session_revocations(user_id uuid,created_at timestamptz);
        create table admin_password_requirements(admin_id uuid);
        create table admin_mfa_recoveries_v2(user_id uuid,created_at timestamptz,state text);
        create table admin_permission_bindings(admin_id uuid);
        create table admin_entreprises(admin_id uuid,enterprise_id uuid,is_active boolean);
        create table radar_notification_preferences(enterprise_id uuid,admin_id uuid,signal_code text,email_enabled boolean,push_enabled boolean);
        create table push_subscriptions(user_id uuid,user_type text,is_active boolean);
        create table work_accidents(id uuid primary key,enterprise_id uuid, employee_id uuid);
        create table encheck_accidents_retires(accident_id uuid);
        create function current_admin_id() returns uuid language sql as $$select nullif(current_setting('app.admin',true),'')::uuid$$;
        create function encheck_admin_channel_allowed() returns boolean language sql as $$select true$$;
        create function encheck_mfa_access_allowed() returns boolean language sql as $$select current_setting('app.mfa',true)='true'$$;
        create function encheck_custom_role_id() returns uuid language sql as $$select null::uuid$$;
        create function admin_has_access_to_enterprise(id uuid) returns boolean language sql as $$select id='${ent}'::uuid$$;
        create function encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$select true$$;
        insert into enterprises values ('${ent}','BJ',true);
        insert into auth.users values ('${admin1}','a@example.com',now(),now(),null),('${admin2}','b@example.com',now(),now(),null);
        insert into admins values ('${admin1}',true,'admin','${admin1}',true),('${admin2}',true,'admin','${admin2}',true);
        insert into admin_entreprises values ('${admin1}','${ent}',true),('${admin2}','${ent}',true);
        -- Aucune préférence Radar : le choix de rappel est indépendant.
        insert into push_subscriptions values ('${admin1}','admin',true);
        insert into work_accidents values ('${accident}','${ent}',null);
      `)
      await db.exec(stockage)
      await expect(db.exec(source)).rejects.toThrow('Prototype rappel accident interdit')
      const rpcSansGarde = source.replace(/-- DEBUT_GARDE_PROTOTYPE[\s\S]*?-- FIN_GARDE_PROTOTYPE/, '')
      await db.exec('update prototype_rappel_configuration set email_actif=true')
      await expect(db.exec(rpcSansGarde)).rejects.toThrow('Configuration des rappels non fermée')
      await db.exec('rollback; update prototype_rappel_configuration set email_actif=false; alter table prototype_rappel_livraison disable row level security')
      await expect(db.exec(rpcSansGarde)).rejects.toThrow('Protection du stockage insuffisante')
      await db.exec('rollback; alter table prototype_rappel_livraison enable row level security; grant insert on prototype_rappel_livraison to authenticated')
      await expect(db.exec(rpcSansGarde)).rejects.toThrow('Protection du stockage insuffisante')
      await db.exec('rollback; revoke insert on prototype_rappel_livraison from authenticated')
      expect((await db.query("select to_regprocedure('public.prototype_rappel_creer(uuid,uuid,text,timestamptz,boolean,boolean)') is null as absent")).rows[0].absent).toBe(true)
      await db.exec(interfaceSql)
      await db.exec(rpcSansGarde)
      await db.exec(`set app.mfa='true'; set app.admin='${admin1}'; set role authenticated`)
      expect((await db.query('select * from prototype_rappel_capacites($1)', [ent])).rows[0]).toEqual({email: false, push: false})
      await expect(db.query(`select prototype_rappel_creer($1,$2,'cnss',now()+interval '1 hour',true,false)`, [ent, accident])).rejects.toThrow()
      await db.exec('reset role; update prototype_rappel_configuration set email_actif=true, push_actif=true; set role authenticated')
      expect((await db.query('select * from prototype_rappel_capacites($1)', [ent])).rows[0]).toEqual({email: true, push: true})
      await db.exec(`reset role; update admins set alertes_email=false where id='${admin1}'; set role authenticated`)
      expect((await db.query('select * from prototype_rappel_capacites($1)', [ent])).rows[0]).toEqual({email: false, push: true})
      await db.exec(`reset role; update admins set alertes_email=true where id='${admin1}'; set role authenticated`)
      const creer = await db.query(`select prototype_rappel_creer($1,$2,'cnss',now()+interval '1 hour',true,false) as id`, [ent, accident])
      const id = creer.rows[0].id
      expect((await db.query('select * from prototype_rappel_lister($1)', [ent])).rows).toHaveLength(1)
      await expect(db.query('select * from prototype_rappel_accident')).rejects.toThrow()
      await db.exec(`set app.admin='${admin2}'`)
      expect((await db.query('select * from prototype_rappel_lister($1)', [ent])).rows).toHaveLength(0)
      expect((await db.query('select prototype_rappel_annuler($1,$2) as ok', [ent, id])).rows[0].ok).toBe(false)
      await db.exec(`set app.mfa='false'`)
      await expect(db.query('select * from prototype_rappel_lister($1)', [ent])).rejects.toThrow()
      await db.exec('reset role')
      await db.query("update prototype_rappel_accident set echeance=now()-interval '1 minute' where id=$1", [id])
      await db.exec('set role service_role')
      expect((await db.query('select * from prototype_rappel_reclamer(20)')).rows).toHaveLength(1)
      expect((await db.query('select * from prototype_rappel_reclamer(20)')).rows).toHaveLength(0)
      // Une autorisation différée ne dépend pas d'une session encore ouverte.
      expect((await db.query('select prototype_rappel_autorisation_valide($1) as ok', [id])).rows[0].ok).toBe(true)
      await db.exec('reset role')
      const verifie = async () => (await db.query('select prototype_rappel_autorisation_valide($1) as ok', [id])).rows[0].ok
      await db.exec(`insert into admin_session_revocations values ('${admin1}',now())`)
      expect(await verifie()).toBe(false)
      await db.exec('delete from admin_session_revocations')
      await db.exec(`insert into admin_account_events(target_id) values ('${admin1}')`)
      expect(await verifie()).toBe(false)
      await db.exec('delete from admin_account_events')
      await db.exec(`update admin_entreprises set is_active=false where admin_id='${admin1}'`)
      expect(await verifie()).toBe(false)
      await db.exec(`update admin_entreprises set is_active=true where admin_id='${admin1}'`)
      await db.exec(`insert into encheck_accidents_retires values ('${accident}')`)
      expect(await verifie()).toBe(false)
      await db.exec('delete from encheck_accidents_retires')
      await db.exec(`insert into admin_password_requirements values ('${admin1}')`)
      expect(await verifie()).toBe(false)
      await db.exec('delete from admin_password_requirements')
      await db.exec(`insert into admin_mfa_recoveries_v2 values ('${admin1}',now(),'pending')`)
      expect(await verifie()).toBe(false)
      await db.exec('delete from admin_mfa_recoveries_v2')
      await db.exec(`update auth.users set updated_at=updated_at+interval '1 second' where id='${admin1}'`)
      expect(await verifie()).toBe(false)
      await db.exec(`update auth.users set updated_at=updated_at-interval '1 second' where id='${admin1}'`)
      expect(await verifie()).toBe(true)
      await db.exec('set role authenticated')
      await expect(db.query('select prototype_rappel_autorisation_valide($1)', [id])).rejects.toThrow()
      await db.exec('reset role; set role service_role')
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [id, 'email'])).rows[0].ok).toBe(true)
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [id, 'email'])).rows[0].ok).toBe(false)
      expect((await db.query('select prototype_rappel_envoi_terminer($1,$2,$3,$4) as ok', [id, 'email', 'incertain', 'timeout'])).rows[0].ok).toBe(true)
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [id, 'email'])).rows[0].ok).toBe(false)
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [id, 'push'])).rows[0].ok).toBe(false)
      // De la création à la livraison : base en mémoire et transport fictif.
      await db.exec(`reset role; set app.admin='${admin1}'; set app.mfa='true'; set role authenticated`)
      const second = (await db.query(`select prototype_rappel_creer($1,$2,'les_deux',now()+interval '1 hour',true,true) as id`, [ent, accident])).rows[0].id
      await db.exec('reset role')
      await db.query("update prototype_rappel_accident set echeance=now()-interval '1 minute' where id=$1", [second])
      await db.exec('set role service_role')
      const aTraiter = (await db.query('select * from prototype_rappel_reclamer(20)')).rows[0]
      const envois = []
      const bilan = await traiterRappel(aTraiter, {
        commencer: async (rid, canal) => (await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [rid, canal])).rows[0].ok,
        verifier: async () => ({ adminId: admin1, userId: admin1, autorise: true, email: 'a@example.com', emailConfirme: true }),
        envoyer: async payload => { envois.push(payload); return { httpStatus: 200, acceptes: 1, echecs: 0 } },
        terminer: async (rid, canal, etat, code) => (await db.query('select prototype_rappel_envoi_terminer($1,$2,$3,$4) as ok', [rid, canal, etat, code])).rows[0].ok,
      })
      expect(bilan.map(b => b.etat)).toEqual(['accepte', 'accepte'])
      expect(envois.map(e => e.userId)).toEqual([admin1, admin1])
      await db.exec('reset role') // PGlite : le rôle factice n’a pas BYPASSRLS.
      expect((await db.query('select etat from prototype_rappel_livraison where rappel_id=$1 order by canal', [second])).rows).toEqual([{ etat: 'accepte' }, { etat: 'accepte' }])
      await db.exec(`set app.admin='${admin1}'; set role authenticated`)
      const suivi = (await db.query('select * from prototype_rappel_lister($1)', [ent])).rows.find(r => r.id === second)
      expect(suivi).toMatchObject({ email_etat: 'accepte', push_etat: 'accepte' })
      await db.exec(`set app.admin='${admin2}'`)
      expect((await db.query('select * from prototype_rappel_lister($1)', [ent])).rows).toHaveLength(0)
      await db.exec('reset role')
      expect((await db.query('select * from prototype_rappel_reclamer(20)')).rows).toHaveLength(0)
      // Interruption : un appel possiblement parti devient incertain, sans relance.
      await db.exec(`set app.admin='${admin1}'; set role authenticated`)
      const troisieme = (await db.query(`select prototype_rappel_creer($1,$2,'cnss',now()+interval '1 hour',true,true) as id`, [ent, accident])).rows[0].id
      await db.exec('reset role')
      await db.query("update prototype_rappel_accident set echeance=now()-interval '1 minute' where id=$1", [troisieme])
      expect((await db.query('select * from prototype_rappel_reclamer(20)')).rows).toHaveLength(1)
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [troisieme, 'email'])).rows[0].ok).toBe(true)
      expect((await db.query('select prototype_rappel_reconcilier() as n')).rows[0].n).toBe(0)
      await db.query("update prototype_rappel_accident set reclame_le=now()-interval '11 minutes' where id=$1", [troisieme])
      await db.query("update prototype_rappel_livraison set modifie_le=now()-interval '11 minutes' where rappel_id=$1", [troisieme])
      expect((await db.query('select prototype_rappel_reconcilier() as n')).rows[0].n).toBe(2)
      expect((await db.query('select canal,etat from prototype_rappel_livraison where rappel_id=$1 order by canal', [troisieme])).rows).toEqual([{ canal: 'email', etat: 'incertain' }, { canal: 'push', etat: 'echec' }])
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [troisieme, 'email'])).rows[0].ok).toBe(false)
      expect((await db.query('select prototype_rappel_envoi_commencer($1,$2) as ok', [troisieme, 'push'])).rows[0].ok).toBe(false)

    } finally { await db.close() }
  })
})
