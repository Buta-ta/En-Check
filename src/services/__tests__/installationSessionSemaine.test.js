import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { assemblerMigrationSession } from '../../../supabase/preparations/horaires/assemblerSession.mjs'

const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
let db

beforeEach(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key, timezone text, module_planning boolean, is_active boolean);
    create table employees(id uuid primary key, enterprise_id uuid, is_active boolean);
    create table attendances(enterprise_id uuid, employee_id uuid, check_time timestamptz, check_type text, anomalie text, is_auto_closed boolean, estimation_remplacee_le timestamptz);
    create table work_schedules(id uuid primary key, enterprise_id uuid, is_active boolean, is_default boolean, valide_du date, valide_au date, start_time time, end_time time, work_days integer[], has_break boolean, break_start time, break_end time, bascule time, late_tolerance_minutes integer);
    create table employee_schedules(employee_id uuid primary key, schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time time, custom_end_time time, custom_work_days integer[], custom_has_break boolean, custom_break_start time, custom_break_end time, custom_bascule time);
    create function encheck_seuil(uuid,text,numeric) returns numeric language sql stable as $$ select $3 $$;
    create function current_admin_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$ select false $$;
    create function encheck_employe_profil(t text) returns jsonb language sql stable as $$
      select case when t='valide' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${ent}')) else jsonb_build_object('ok',false) end $$;
    create function encheck_borne_scope(t text) returns jsonb language sql stable as $$
      select case when t='borne' then jsonb_build_object('ok',true,'enterprise_id','${ent}') else jsonb_build_object('ok',false) end $$;
    insert into enterprises values('${ent}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true);`)
  for (const fichier of [
    '20261217170550_mode_pause_entreprise_pointage.sql',
    '20261217171338_mode_pause_retrait_sans_repli.sql',
    '20261217183544_pause_session_enveloppes_verrouillees.sql',
  ]) await db.exec(readFileSync(`supabase/migrations/${fichier}`, 'utf8'))
})
afterEach(async () => { await db?.close() })

describe('assemblage local transactionnel du moteur de session', () => {
  it('conserve le SQL complet installé comme migration rejouable', () => {
    const source = assemblerMigrationSession()
    expect(readFileSync('supabase/preparations/horaires/20261222100000_session_assemblee.sql', 'utf8')).toBe(source)
    expect(readFileSync('supabase/migrations/20261217212049_installation_moteur_session_verrouille.sql', 'utf8')).toContain(source)
  })
  it('installe le moteur derrière les enveloppes gardées sans activer les anciennes protections', async () => {
    await db.exec(assemblerMigrationSession())
    const etat = (await db.query(`select
      to_regprocedure('public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamp with time zone)') is not null moteur,
      has_function_privilege('anon','encheck_semaine_pause_session_salarie(text)','execute') salarie,
      has_function_privilege('authenticated','encheck_semaine_pause_session_borne(text,uuid)','execute') borne,
      has_function_privilege('anon','encheck_semaine_pause_session_reponse(uuid,uuid,timestamptz)','execute') interne,
      encheck_mode_pause_session_prete() pret,
      (select count(*)::int from encheck_semaine_transition_prototype) transitions,
      (select count(*)::int from pg_trigger where tgname like 'encheck_semaine_%' and tgrelid in ('public.work_schedules'::regclass,'public.employee_schedules'::regclass,'public.employees'::regclass) and tgenabled<>'D') anciennes_gardes_actives`)).rows[0]
    expect(etat).toEqual({ moteur: true, salarie: true, borne: true, interne: false, pret: false, transitions: 0, anciennes_gardes_actives: 0 })
    expect((await db.query("select encheck_semaine_pause_session_salarie('valide') r")).rows[0].r).toEqual({ ok: false })

    // Simulation locale uniquement : le serveur renvoie inconnu et ne divulgue
    // pas une ancienne pause comme si elle était historisée.
    await db.exec("create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$")
    await db.query('insert into encheck_mode_pause_entreprise(enterprise_id,session_autorisee,bascule_effectuee) values($1,true,true)', [ent])
    await db.query("insert into attendances(enterprise_id,employee_id,check_time,check_type) values($1,$2,statement_timestamp()-interval '1 hour','in')", [ent,emp])
    await db.exec('set role anon')
    expect((await db.query("select encheck_semaine_pause_session_salarie('valide') r")).rows[0].r).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', raison: 'pause_ancienne_non_historisee' })
    expect((await db.query("select encheck_semaine_pause_session_borne('borne',$1) r", [emp])).rows[0].r).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu' })
    await db.exec('reset role')
  })

  it('reprend une installation interrompue sans activer les pilotes ou leurs autres modules', async () => {
    const autre = '10000000-0000-0000-0000-000000000002'
    await db.exec(`alter table enterprises add column module_paie boolean not null default false,
      add column module_heures_sup boolean not null default false;
      update enterprises set module_paie=true,module_heures_sup=true where id='${ent}';
      insert into enterprises(id,timezone,module_planning,is_active) values('${autre}','UTC',false,true)`)
    const candidat = assemblerMigrationSession()
    const pointInterruption = '-- Source : 20261221160000_semaine_coupure_lecture.sql'
    expect(candidat).toContain(pointInterruption)
    const interrompu = candidat.replace(pointInterruption, `select 1/0;\n${pointInterruption}`)
    await expect(db.exec(interrompu)).rejects.toThrow(/division by zero/i)
    await db.exec('rollback')
    expect((await db.query("select to_regclass('public.encheck_semaine_prototype') is null absent")).rows[0].absent).toBe(true)
    expect((await db.query("select encheck_mode_pause_session_prete() pret")).rows[0].pret).toBe(false)

    // Une nouvelle tentative complète après rollback doit rester une simple
    // installation : ni levée du verrou, ni activation implicite par pilote.
    await db.exec(candidat)
    const resultats = (await db.query(`select id,module_planning,module_paie,module_heures_sup,
      public.encheck_mode_pause_interne(id)->>'mode' mode from enterprises order by id`)).rows
    expect(resultats).toEqual([
      { id: ent, module_planning: true, module_paie: true, module_heures_sup: true, mode: 'historique' },
      { id: autre, module_planning: false, module_paie: false, module_heures_sup: false, mode: 'historique' },
    ])
    expect((await db.query('select encheck_mode_pause_session_prete() pret, (select count(*)::int from encheck_semaine_transition_prototype) transitions')).rows[0]).toEqual({ pret: false, transitions: 0 })
    expect((await db.query("select encheck_semaine_pause_session_salarie('valide') r")).rows[0].r).toEqual({ ok: false })
  })

  it('installe le même assemblage en une commande SQL dynamique atomique', async () => {
    const candidat = assemblerMigrationSession().replace(/^begin;\s*$/m, '').replace(/^commit;\s*$/m, '')
    expect(candidat).not.toContain('$encheck_installation$')
    expect(candidat).not.toContain('$encheck_source$')
    await db.exec(`do $encheck_installation$ begin execute $encheck_source$${candidat}$encheck_source$; end $encheck_installation$;`)
    expect((await db.query("select to_regprocedure('public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamp with time zone)') is not null moteur, encheck_mode_pause_session_prete() pret")).rows[0]).toEqual({ moteur: true, pret: false })
  })

  it('en cas d’erreur, annule toute installation et conserve les enveloppes initiales verrouillées', async () => {
    const sql = assemblerMigrationSession().replace(/commit;\s*$/, 'select 1/0;\ncommit;')
    await expect(db.exec(sql)).rejects.toThrow(/division by zero/i)
    await db.exec('rollback')
    const etat = (await db.query(`select
      to_regclass('public.encheck_semaine_prototype') is null aucune_table,
      to_regprocedure('public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamp with time zone)') is null aucun_moteur,
      has_function_privilege('anon','encheck_semaine_pause_session_salarie(text)','execute') enveloppe_accessible,
      encheck_mode_pause_session_prete() pret`)).rows[0]
    expect(etat).toEqual({ aucune_table: true, aucun_moteur: true, enveloppe_accessible: true, pret: false })
    expect((await db.query("select encheck_semaine_pause_session_salarie('valide') r")).rows[0].r).toEqual({ ok: false })
  })
})
