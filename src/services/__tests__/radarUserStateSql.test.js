import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = readFileSync('supabase/migrations/20261228000002_radar_user_state_and_preferences.sql', 'utf8')
const LIVRAISON = readFileSync('supabase/migrations/20261228000003_radar_provenance_and_delivery.sql', 'utf8')
const REPOS_QUOTIDIEN = readFileSync('supabase/migrations/20261228000005_radar_repos_quotidien.sql', 'utf8')
const RETRAITE_RH = readFileSync('supabase/migrations/20261228000008_radar_retraite_rh.sql', 'utf8')
const CONTRAT_ECHEANCE = readFileSync('supabase/migrations/20261228000009_radar_echeance_contrat.sql', 'utf8')
const WORKLIST = readFileSync('supabase/migrations/20261228000012_radar_file_signaux_pour_travail.sql', 'utf8')
const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MANAGER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const FOREIGN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const SIGNAL = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const SIGNAL_AUTO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const EMPLOYEE = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
let db

async function as(id, options = {}) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id',$1,false),set_config('app.channel',$2,false),set_config('app.mfa',$3,false),set_config('app.custom',$4,false)", [id || '', options.channel ?? 'yes', options.mfa ?? 'yes', options.custom ?? ''])
  await db.exec('set role authenticated')
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.role() returns text language sql stable as $$ select coalesce(current_setting('app.role',true),'authenticated') $$;
    create table public.enterprises(id uuid primary key,country_code text default 'BJ',timezone text default 'Africa/Porto-Novo');
    create table public.employees(id uuid primary key, enterprise_id uuid not null, is_active boolean not null default true, contract_end_date date);
    create table public.admins(id uuid primary key, role text not null, is_active boolean not null default true);
    create table public.admin_entreprises(admin_id uuid not null, enterprise_id uuid not null, is_active boolean not null default true);
    create table public.radar_signals(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid not null references public.enterprises(id),
      signal_code text not null, family text not null default 'presence', horizon text not null default 'now',
      severity text not null default 'warning', target_type text, target_id uuid,
      title text not null default 'Signal test', detail text, recommended_action jsonb not null default '{}',
      detected_at timestamptz not null default now(), status text not null default 'open',
      valid_until timestamptz not null default (now()+interval '2 days'),
      resolved_at timestamptz, resolved_by uuid, dedupe_key text not null default 'test', data jsonb not null default '{}'
    );
    create unique index radar_signals_open_dedupe on public.radar_signals(enterprise_id,signal_code,dedupe_key) where status='open';
    create function public.current_admin_id() returns uuid language sql stable as $$
      select nullif(current_setting('app.admin_id',true),'')::uuid $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$
      select coalesce(current_setting('app.channel',true),'yes')='yes' $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$
      select coalesce(current_setting('app.mfa',true),'yes')='yes' $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select nullif(current_setting('app.custom',true),'')::uuid $$;
    create function public.admin_has_access_to_enterprise(p uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id() and a.is_active
        and (a.role='super_admin' or exists(select 1 from public.admin_entreprises ae
          where ae.admin_id=a.id and ae.enterprise_id=p and ae.is_active))) $$;
    insert into public.enterprises values ('${ENT_A}'),('${ENT_B}');
    insert into public.admins values ('${ADMIN}','admin',true),('${MANAGER}','manager',true),('${FOREIGN}','admin',true);
    insert into public.admin_entreprises values ('${ADMIN}','${ENT_A}',true),('${MANAGER}','${ENT_A}',true),('${FOREIGN}','${ENT_B}',true);
    insert into public.employees(id,enterprise_id) values ('${EMPLOYEE}','${ENT_A}');
    insert into public.radar_signals(id,enterprise_id,signal_code) values ('${SIGNAL}','${ENT_A}','pointage_manque');
  `)
  await db.exec(MIGRATION)
  await db.exec(LIVRAISON)
  await db.exec(REPOS_QUOTIDIEN)
  await db.exec(RETRAITE_RH)
  await db.exec(CONTRAT_ECHEANCE)
  await db.exec(WORKLIST)
})

afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec('reset role; delete from public.radar_notification_delivery_attempts; delete from public.radar_notification_deliveries; delete from public.radar_signal_user_state; delete from public.radar_notification_preferences; update public.radar_signals set status=\'open\',resolved_at=null,resolved_by=null;')
})

describe('états personnels et préférences Radar', () => {
  it('sert la worklist filtrable avec preuve, état personnel et statut de livraison privé à l’admin', async () => {
    await db.query("insert into public.radar_notification_deliveries(signal_id,enterprise_id,admin_id,channel,status,idempotency_key) values ($1,$2,$3,'email','accepted','worklist-test')",[SIGNAL,ENT_A,ADMIN])
    await as(ADMIN)
    await db.query("select public.radar_signal_set_personal_state($1,'read',null)",[SIGNAL])
    const own = await db.query('select * from public.radar_signal_worklist_for_admin($1,$2,$3,$4)',[ENT_A,'presence','warning',10])
    expect(own.rows).toHaveLength(1)
    expect(own.rows[0]).toMatchObject({id:SIGNAL,signal_code:'pointage_manque',data:{},delivery_status:[{channel:'email',status:'accepted',attempt_count:0}]})
    expect(own.rows[0].read_at).not.toBeNull()
    await as(MANAGER)
    const manager = await db.query('select * from public.radar_signal_worklist_for_admin($1,null,null,10)',[ENT_A])
    expect(manager.rows[0].delivery_status).toEqual([])
    await expect(db.query('select * from public.radar_signal_worklist_for_admin($1,null,null,10)',[ENT_B])).rejects.toThrow(/accès à la file Radar refusé/i)
  })

  it('persiste lecture et report pour le compte courant uniquement', async () => {
    await as(ADMIN)
    await db.query("select public.radar_signal_set_personal_state($1,'read',null)", [SIGNAL])
    await db.query("select public.radar_signal_set_personal_state($1,'snooze',now()+interval '1 day')", [SIGNAL])
    const feed = await db.query('select id,read_at,snoozed_until from public.radar_signal_feed_for_admin($1,10)',[ENT_A])
    expect(feed.rows).toHaveLength(1)
    expect(feed.rows[0].id).toBe(SIGNAL)
    expect(feed.rows[0].read_at).not.toBeNull()
    expect(feed.rows[0].snoozed_until).not.toBeNull()
    await db.exec('reset role')
    let rows = await db.query('select admin_id,read_at,snoozed_until from public.radar_signal_user_state where signal_id=$1', [SIGNAL])
    expect(rows.rows).toHaveLength(1)
    expect(rows.rows[0].admin_id).toBe(ADMIN)
    expect(rows.rows[0].read_at).not.toBeNull()
    expect(rows.rows[0].snoozed_until).not.toBeNull()

    await as(MANAGER)
    await db.query("select public.radar_signal_set_personal_state($1,'read',null)", [SIGNAL])
    await db.exec('reset role')
    rows = await db.query('select admin_id from public.radar_signal_user_state where signal_id=$1 order by admin_id', [SIGNAL])
    expect(rows.rows.map(row => row.admin_id)).toEqual([ADMIN, MANAGER])
  })

  it('valide la fenêtre du report et refuse un signal hors entreprise', async () => {
    await as(ADMIN)
    await expect(db.query("select public.radar_signal_set_personal_state($1,'snooze',now()+interval '31 days')", [SIGNAL])).rejects.toThrow(/report requis/i)
    await as(FOREIGN)
    await expect(db.query("select public.radar_signal_set_personal_state($1,'read',null)", [SIGNAL])).rejects.toThrow(/périmètre/i)
  })

  it('enregistre les préférences par événement et les isole par entreprise et utilisateur', async () => {
    await as(ADMIN)
    await db.query("select public.radar_notification_preference_set($1,'pointage_manque',true,false,true,true,7::smallint)", [ENT_A])
    const own = await db.query('select * from public.radar_notification_preferences_lire($1)', [ENT_A])
    expect(own.rows).toHaveLength(1)
    expect(own.rows[0]).toMatchObject({signal_code:'pointage_manque',email_enabled:true,push_enabled:false,sound_enabled:true,daily_digest_enabled:true,digest_hour:7})
    await as(MANAGER)
    expect((await db.query('select * from public.radar_notification_preferences_lire($1)', [ENT_A])).rows).toEqual([])
    await expect(db.query("select public.radar_notification_preference_set($1,'not-a-real-event',true,false,false,false,8::smallint)", [ENT_A])).rejects.toThrow(/invalide/i)
  })

  it('refuse la résolution par manager, puis permet une résolution administrateur', async () => {
    await as(MANAGER)
    await expect(db.query('select public.radar_signal_resolve($1)', [SIGNAL])).rejects.toThrow(/administrateur/i)
    await as(ADMIN)
    await db.query('select public.radar_signal_resolve($1)', [SIGNAL])
    await db.exec('reset role')
    const result = await db.query('select status,resolved_by,resolved_at from public.radar_signals where id=$1', [SIGNAL])
    expect(result.rows[0].status).toBe('resolved')
    expect(result.rows[0].resolved_by).toBe(ADMIN)
    expect(result.rows[0].resolved_at).not.toBeNull()
  })

  it('planifie les canaux consentis une seule fois et journalise les tentatives', async () => {
    await as(ADMIN)
    await db.query("select public.radar_notification_preference_set($1::uuid,'all'::text,false,true,false,false,8::smallint)",[ENT_A])
    await db.query("select public.radar_notification_preference_set($1::uuid,'pointage_manque'::text,true,false,false,false,8::smallint)",[ENT_A])
    await as(MANAGER)
    await db.query("select public.radar_notification_preference_set($1::uuid,'all'::text,false,true,false,false,8::smallint)",[ENT_A])
    await db.exec('reset role; set role service_role')
    const planned = await db.query('select public.radar_notification_planifier($1) as count',[SIGNAL])
    expect(planned.rows[0].count).toBe(2)
    expect((await db.query('select public.radar_notification_planifier($1) as count',[SIGNAL])).rows[0].count).toBe(0)
    const claimed = await db.query('select id from public.radar_notification_reclamer(10) order by id')
    expect(claimed.rows).toHaveLength(2)
    await db.exec('reset role')
    const deliveries = await db.query('select admin_id,channel,status,id from public.radar_notification_deliveries order by channel')
    expect(deliveries.rows.map(row => [row.admin_id,row.channel,row.status])).toEqual([
      [ADMIN,'email','sending'],[MANAGER,'push','sending'],
    ])
    await db.exec('set role service_role')
    await db.query("select public.radar_notification_tentative_enregistrer($1,'failed','temporary', null)",[deliveries.rows[0].id])
    expect((await db.query('select public.radar_notification_replanifier($1) as radar_notification_replanifier',[deliveries.rows[0].id])).rows[0].radar_notification_replanifier).toBe(true)
    const retried = await db.query('select id from public.radar_notification_reclamer(10)')
    expect(retried.rows.map(row => row.id)).toEqual([deliveries.rows[0].id])
    await db.query("select public.radar_notification_tentative_enregistrer($1,'accepted',null, 'provider-1')",[deliveries.rows[0].id])
    await db.query("select public.radar_notification_tentative_enregistrer($1,'uncertain','timeout', null)",[deliveries.rows[1].id])
    await expect(db.query('select public.radar_notification_replanifier($1)',[deliveries.rows[1].id])).resolves.toMatchObject({rows:[{radar_notification_replanifier:false}]})
    await expect(db.query("select public.radar_notification_tentative_enregistrer($1,'failed','timeout', null)",[deliveries.rows[1].id])).rejects.toThrow(/état non enregistrable/i)
    await db.exec('reset role')
    const attempts = await db.query('select outcome from public.radar_notification_delivery_attempts order by id')
    expect(attempts.rows.map(row => row.outcome)).toEqual(['failed','accepted','uncertain'])
  })

  it('alimente automatiquement l’outbox à la création d’un signal Radar', async () => {
    await as(ADMIN)
    await db.query("select public.radar_notification_preference_set($1::uuid,'pointage_manque'::text,true,false,false,false,8::smallint)",[ENT_A])
    await db.exec('reset role')
    await db.query("insert into public.radar_signals(id,enterprise_id,signal_code,title,dedupe_key) values ($1,$2,'pointage_manque','Alerte de pointage','signal-auto-dedupe')",[SIGNAL_AUTO,ENT_A])
    const rows = await db.query('select signal_id,admin_id,channel,status from public.radar_notification_deliveries where signal_id=$1',[SIGNAL_AUTO])
    expect(rows.rows).toEqual([{signal_id:SIGNAL_AUTO,admin_id:ADMIN,channel:'email',status:'pending'}])
  })

  it('n’autorise le producteur repos quotidien qu’au service role et persiste la preuve idempotente', async () => {
    const payload = [ENT_A, EMPLOYEE, '2026-11-08', '2026-11-07T18:00:00Z', '2026-11-08T04:00:00Z', 10, 11, 'employe', null, '2026-01-01', 'BJ', 'Africa/Porto-Novo']
    await expect(db.query(`select public.radar_repos_quotidien_enregistrer($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, payload)).rejects.toThrow(/worker Radar requis/i)
    await db.query("select set_config('app.role','service_role',false)")
    await db.exec('set role service_role')
    const first = await db.query(`select public.radar_repos_quotidien_enregistrer($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) as id`, payload)
    const second = await db.query(`select public.radar_repos_quotidien_enregistrer($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) as id`, payload)
    expect(first.rows[0].id).toBe(second.rows[0].id)
    await db.exec('reset role')
    await db.query("select set_config('app.role','authenticated',false)")
    const signal = await db.query("select id,signal_code,source_status,jurisdiction_code,data->>'observed_rest_hours' as heures from public.radar_signals where signal_code='repos_quotidien'")
    expect(signal.rows).toHaveLength(1)
    expect(signal.rows[0]).toMatchObject({signal_code:'repos_quotidien',source_status:'complete',jurisdiction_code:'BJ',heures:'10'})
    await expect(db.query('select public.radar_repos_quotidien_resoudre($1,$2)',[ENT_A,EMPLOYEE])).rejects.toThrow(/worker Radar requis/i)
    await db.query("select set_config('app.role','service_role',false)")
    await db.exec('set role service_role')
    expect((await db.query('select public.radar_repos_quotidien_resoudre($1,$2) as count',[ENT_A,EMPLOYEE])).rows[0].count).toBe(1)
    await db.exec('reset role')
    await db.query("select set_config('app.role','authenticated',false)")
    expect((await db.query('select status from public.radar_signals where id=$1',[signal.rows[0].id])).rows[0].status).toBe('resolved')
  })

  it('réserve les rappels retraite au worker, les dédoublonne et les résout', async () => {
    const args = [ENT_A,EMPLOYEE,'confirmed','2027-11-20',[12,6,3],'Rappel préparatoire à confirmer auprès de la CNSS.',true]
    await expect(db.query('select public.radar_retraite_rappel_enregistrer($1,$2,$3,$4,$5,$6,$7)',args)).rejects.toThrow(/worker Radar requis/i)
    await db.query("select set_config('app.role','service_role',false)")
    await db.exec('set role service_role')
    const one = await db.query('select public.radar_retraite_rappel_enregistrer($1,$2,$3,$4,$5,$6,$7) as id',args)
    const two = await db.query('select public.radar_retraite_rappel_enregistrer($1,$2,$3,$4,$5,$6,$7) as id',args)
    expect(one.rows[0].id).toBe(two.rows[0].id)
    await expect(db.query('select public.radar_retraite_rappel_enregistrer($1,$2,$3,$4,$5,$6,$7)',[ENT_B,EMPLOYEE,...args.slice(2)])).rejects.toThrow(/salarié actif BJ requis/i)
    expect((await db.query('select public.radar_retraite_rappels_resoudre($1,$2) as count',[ENT_A,EMPLOYEE])).rows[0].count).toBe(1)
    await db.exec('reset role')
    await db.query("select set_config('app.role','authenticated',false)")
    const row = await db.query("select signal_code,status,source_status,jurisdiction_code,data->>'interpretation' as note from public.radar_signals where signal_code='echeance_retraite'")
    expect(row.rows[0]).toMatchObject({signal_code:'echeance_retraite',status:'resolved',source_status:'complete',jurisdiction_code:'BJ'})
    expect(row.rows[0].note).toContain('ni décision d’admissibilité')
  })

  it('persiste l’échéance de contrat issue de la fiche RH et clôt les rappels hors fenêtre', async () => {
    await db.query("update public.employees set contract_end_date='2026-11-20' where id=$1",[EMPLOYEE])
    const args = [ENT_A,EMPLOYEE,'2026-11-08',12]
    await expect(db.query('select public.radar_contrat_echeance_enregistrer($1,$2,$3,$4)',args)).rejects.toThrow(/worker Radar requis/i)
    await db.query("select set_config('app.role','service_role',false)")
    await db.exec('set role service_role')
    const first = await db.query('select public.radar_contrat_echeance_enregistrer($1,$2,$3,$4) as id',args)
    const again = await db.query('select public.radar_contrat_echeance_enregistrer($1,$2,$3,$4) as id',args)
    expect(first.rows[0].id).toBe(again.rows[0].id)
    await expect(db.query('select public.radar_contrat_echeance_enregistrer($1,$2,$3,$4)',[ENT_A,EMPLOYEE,'2026-11-08',31])).rejects.toThrow(/fenêtre/i)
    expect((await db.query('select public.radar_contrat_echeance_resoudre($1,$2) as count',[ENT_A,EMPLOYEE])).rows[0].count).toBe(1)
    await db.exec('reset role')
    await db.query("select set_config('app.role','authenticated',false)")
    const result = await db.query("select signal_code,status,source_code,data->>'interpretation' as note from public.radar_signals where signal_code='echeance_contrat'")
    expect(result.rows[0].status).toBe('resolved')
    expect(result.rows[0].source_code).toBe('employee_contract_end_date')
    expect(result.rows[0].note).toContain('pas une conclusion')
  })

  it('conserve le pays/la règle et distingue un contrôle incomplet', async () => {
    await db.query("update public.radar_signals set source_status='partial',source_code='pointages',jurisdiction_code='BJ',legal_rule_key='repos_minimum_heures',legal_rule_version='v2',legal_effective_date='2026-01-01',legal_reference='Code du travail' where id=$1",[SIGNAL])
    const row = await db.query('select source_status,jurisdiction_code,legal_rule_key,legal_rule_version from public.radar_signals where id=$1',[SIGNAL])
    expect(row.rows[0]).toEqual({source_status:'partial',jurisdiction_code:'BJ',legal_rule_key:'repos_minimum_heures',legal_rule_version:'v2'})
    await expect(db.query("update public.radar_signals set jurisdiction_code='BJN' where id=$1",[SIGNAL])).rejects.toThrow()
  })

  it('annule les livraisons en attente quand le signal est résolu', async () => {
    await as(ADMIN)
    await db.query("select public.radar_notification_preference_set($1::uuid,'pointage_manque'::text,true,false,false,false,8::smallint)",[ENT_A])
    await db.exec('reset role; set role service_role')
    await db.query('select public.radar_notification_planifier($1)',[SIGNAL])
    await db.exec('reset role')
    await as(ADMIN)
    await db.query('select public.radar_signal_resolve($1)',[SIGNAL])
    await db.exec('reset role')
    const rows = await db.query('select status from public.radar_notification_deliveries')
    expect(rows.rows).toEqual([{status:'cancelled'}])
  })

  it('refuse accès sans MFA/canal et interdit les écritures directes', async () => {
    await as(ADMIN,{mfa:'no'})
    await expect(db.query('select * from public.radar_notification_preferences_lire($1)',[ENT_A])).rejects.toThrow(/refusé/i)
    await as(ADMIN,{channel:'no'})
    await expect(db.query("select public.radar_notification_preference_set($1::uuid,'all'::text,false,true,false,false,8::smallint)",[ENT_A])).rejects.toThrow(/refusé/i)
    await as(ADMIN)
    await expect(db.query('insert into public.radar_signal_user_state(signal_id,admin_id) values ($1,$2)',[SIGNAL,ADMIN])).rejects.toThrow(/permission denied/i)
    await expect(db.query('select * from public.radar_notification_preferences')).rejects.toThrow(/permission denied/i)
  })
})
