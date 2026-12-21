import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Exécution locale de la chaîne candidate sur un schéma synthétique. Elle
// vérifie les contrats SQL et les déclencheurs, pas Auth/RLS/PostgREST live.
const migrations = [
  'supabase/migrations/20261219172413_planning_exception_dates_et_protection_bulletins.sql',
  'supabase/migrations/20261219172452_planning_protections_cases_horaires.sql',
  'supabase/migrations/20261219221725_planning_paie_verrous_confirmation.sql',
  'supabase/migrations/20261222000001_planning_couleurs_cases_protegees.sql',
]
const ENT = '10000000-0000-4000-8000-000000000001'
const ADMIN = '20000000-0000-4000-8000-000000000001'
const MANAGER = '20000000-0000-4000-8000-000000000002'
const EMP = '30000000-0000-4000-8000-000000000001'
const SCHEDULE = '40000000-0000-4000-8000-000000000001'
const candidateSql = readFileSync(migrations[2], 'utf8')

function fonctionCandidate(nom) {
  const matches = [...candidateSql.matchAll(new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function public\\.${nom}\\([\\s\\S]*?end \\$\\$;`, 'gi',
  ))]
  if (!matches.length) throw new Error(`Fonction candidate absente : ${nom}`)
  return matches.at(-1)[0]
}

let db
let savepointIndex = 0

async function attendEchec(action, code) {
  const savepoint = `echec_${++savepointIndex}`
  await db.exec(`savepoint ${savepoint}`)
  let erreur
  try { await action() } catch (cause) { erreur = cause }
  if (!erreur) {
    await db.exec(`rollback to ${savepoint}; release ${savepoint}`)
    throw new Error(`Échec ${code} attendu, mais l'opération a réussi.`)
  }
  await db.exec(`rollback to ${savepoint}; release ${savepoint}`)
  if (code) expect(erreur.code).toBe(code)
  return erreur
}

async function commeProprietaire(action) {
  await db.exec('reset role')
  try { return await action() } finally { await db.exec('set local role authenticated') }
}

async function dates(decalage, duree = 0) {
  return (await db.query(
    "select (current_date+$1::integer)::text debut,(current_date+$2::integer)::text fin",
    [decalage, decalage + duree],
  )).rows[0]
}

function photo(debut, fin) {
  return {
    enterprise_id: ENT, employee_id: EMP, period_start: debut, period_end: fin,
    currency: 'XOF', gross_salary: 1000, net_salary: 900, details: {},
  }
}

async function etablir(debut, fin, confirmation = true) {
  return db.query(
    'select public.encheck_paie_bulletin_etablir_v2($1,$2,$3::date,$4::date,$5::jsonb,$6) data',
    [ENT, EMP, debut, fin, JSON.stringify(photo(debut, fin)), confirmation],
  )
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid',true),'')::uuid
    $$;

    create table public.enterprises(
      id uuid primary key, timezone text not null, module_planning boolean not null default true,
      is_active boolean default true
    );
    create table public.admins(
      id uuid primary key, role text, is_active boolean not null default true,
      user_id uuid, enterprise_id uuid
    );
    create table public.employees(
      id uuid primary key, enterprise_id uuid not null, is_active boolean not null default true,
      user_id uuid, manager_employee_id uuid
    );
    create table public.employee_payslips(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid, employee_id uuid,
      period_start date, period_end date, currency text, gross_salary numeric, net_salary numeric,
      total_earnings numeric, total_deductions numeric, worked_days numeric, worked_hours numeric,
      overtime_hours numeric, overtime_amount numeric, absence_days numeric, taxable_income numeric,
      income_tax numeric, employee_contributions numeric, employer_contributions numeric,
      bonuses_total numeric, deductions_total numeric, details jsonb, is_deleted boolean,
      deleted_at timestamptz, deleted_by uuid, sent_by uuid, status text, sent_at timestamptz
    );
    create table public.employee_payslips_archive(
      id uuid primary key default gen_random_uuid(), ligne jsonb not null
    );
    create table public.attendances(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid, employee_id uuid,
      check_time timestamptz not null, check_type text not null
    );
    create table public.work_schedules(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid, name text,
      start_time time, end_time time, work_days integer[], has_break boolean,
      break_start time, break_end time, is_default boolean, is_active boolean,
      valide_du date, valide_au date, created_at timestamptz default now()
    );
    -- La table de production employee_schedules n'a pas de dates d'effet :
    -- exécuter ses gardes sans ces colonnes évite de masquer une dépendance.
    create table public.employee_schedules(
      id uuid primary key default gen_random_uuid(), employee_id uuid, schedule_id uuid,
      is_active boolean default true, use_custom_hours boolean,
      custom_start_time time, custom_end_time time, custom_has_break boolean,
      custom_break_start time, custom_break_end time, custom_work_days integer[],
      custom_color text, custom_day_colors jsonb, updated_at timestamptz
    );
    create table public.encheck_planning_titres_cartes(
      enterprise_id uuid, employee_id uuid, date_travail date, titre text,
      primary key(enterprise_id,employee_id,date_travail)
    );
    create function public.current_admin_id() returns uuid language sql stable as $$
      select nullif(current_setting('test.admin',true),'')::uuid
    $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select null::uuid
    $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$
      select true
    $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$
      select true
    $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$
      select public.current_admin_id() is not null
    $$;
    create function public.encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$
      select public.current_admin_id() is not null
    $$;
    grant usage on schema public to anon,authenticated,service_role;
    grant insert,update,delete,select on public.work_schedules,public.employee_schedules to authenticated;
    -- Reproduire les privilèges par défaut Supabase observés en production.
    -- Les migrations doivent retirer anon/authenticated/Public; service_role
    -- reste l'identité serveur privilégiée, distincte d'un JWT utilisateur.
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
  `)
  for (const path of migrations) await db.exec(readFileSync(path, 'utf8'))
})

afterAll(async () => db.close())
beforeEach(async () => {
  await db.exec('begin')
  await db.query('insert into public.enterprises(id,timezone,module_planning) values($1,\'UTC\',true)', [ENT])
  await db.query('insert into public.admins(id,role,is_active,user_id,enterprise_id) values($1,\'admin\',true,$1,$2)', [ADMIN, ENT])
  await db.query('insert into public.employees(id,enterprise_id,is_active) values($1,$2,true)', [EMP, ENT])
  await db.query(`insert into public.work_schedules(
    id,enterprise_id,name,start_time,end_time,work_days,has_break,is_default,is_active
  ) values($1,$2,'Horaire général','09:00','17:00','{1,2,3,4,5}',false,true,true)`, [SCHEDULE, ENT])
  await db.exec(`
    select set_config('test.admin','${ADMIN}',true),set_config('test.uid','${ADMIN}',true);
    set local role authenticated;
  `)
})
afterEach(async () => db.exec('rollback'))

describe('protections Planning/Paie — migration candidate, fixtures PGlite uniquement', () => {
  it('réconcilie la lecture directe des exceptions avec le périmètre manager de production', () => {
    const lecture = fonctionCandidate('encheck_horaire_exception_datee_lire').toLowerCase()
    expect(lecture).toContain("v_role='manager'")
    expect(lecture).toContain('encheck_planning_manager_cible_autorise(p_enterprise,p_employee)')
  })

  it('refuse par la RPC de lecture un manager hors de son périmètre', async () => {
    const periode = await dates(1)
    await commeProprietaire(async () => {
      await db.query(
        "insert into public.admins(id,role,is_active,user_id,enterprise_id) values($1,'manager',true,$1,$2)",
        [MANAGER, ENT],
      )
      await db.query(
        'insert into public.employees(id,enterprise_id,is_active,user_id) values($1,$2,true,$1)',
        [MANAGER, ENT],
      )
    })
    await db.query("select set_config('test.admin',$1,true),set_config('test.uid',$1,true)", [MANAGER])
    expect(await attendEchec(() => db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date)',
      [ENT, EMP, periode.debut, periode.fin],
    ), '42501')).toBeDefined()

    await commeProprietaire(() => db.query(
      'update public.employees set manager_employee_id=$1 where id=$2', [MANAGER, EMP],
    ))
    const lecture = await db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date) data',
      [ENT, EMP, periode.debut, periode.fin],
    )
    expect(lecture.rows[0].data).toMatchObject({ du: periode.debut, au: periode.fin, complet: true })
  })

  it('limite les RPC aux rôles authentifiés prévus et garde les tables privées', async () => {
    const nomsFonctions = [
      'encheck_planning_protection_historique_immuable', 'encheck_planning_jour_protege',
      'encheck_planning_plage_protegee', 'encheck_planning_pointage_protege',
      'encheck_planning_protections_lire', 'encheck_planning_paie_verrouiller_v1',
      'encheck_planning_confirmer_v1', 'encheck_planning_confirmation_invalider',
      'encheck_planning_confirmation_invalider_trigger', 'encheck_planning_horaires_protection_guard',
      'encheck_planning_verifier_modele_protege', 'encheck_planning_horaires_truncate_guard',
      'encheck_planning_titre_protection_guard', 'encheck_planning_paie_verrou_consomme_apres_registre',
      'encheck_planning_exceptions_datees_v1_enregistrer_interne',
      'encheck_planning_exception_corriger_v1_interne', 'encheck_planning_exceptions_datees_v1_enregistrer',
      'encheck_planning_exception_corriger_v1', 'encheck_planning_exception_correction_autorisee',
      'encheck_planning_case_verrou_exception_guard', 'encheck_planning_case_verrou_attendance_guard',
      'encheck_planning_attendances_truncate_guard', 'encheck_paie_bulletin_etablir_v1',
      'encheck_paie_bulletin_etablir_v2',
    ]
    const rpcAutorisees = [
      'encheck_planning_protections_lire', 'encheck_planning_paie_verrouiller_v1',
      'encheck_planning_confirmer_v1', 'encheck_planning_exceptions_datees_v1_enregistrer',
      'encheck_planning_exception_corriger_v1', 'encheck_paie_bulletin_etablir_v2',
    ]
    const aclFonctions = await db.query(`
      select p.proname,
        has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_execute,
        has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
        has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname=any($1::text[])
    `, [nomsFonctions])
    expect(aclFonctions.rows).toHaveLength(nomsFonctions.length)
    expect(aclFonctions.rows.filter(ligne => ligne.auth_execute).map(ligne => ligne.proname).sort())
      .toEqual([...rpcAutorisees].sort())
    expect(aclFonctions.rows.every(ligne => !ligne.anon_execute)).toBe(true)
    expect(aclFonctions.rows.every(ligne => ligne.service_execute)).toBe(true)

    const tablesPrivees = [
      'encheck_planning_exception_write_context', 'encheck_planning_paie_periode_verrous',
      'encheck_planning_paie_verrous_historique', 'encheck_planning_confirmations',
      'encheck_planning_confirmation_historique',
    ]
    const aclTables = await db.query(`
      select c.relname,c.relrowsecurity,
        has_table_privilege('authenticated',c.oid,'SELECT') as auth_select,
        has_table_privilege('authenticated',c.oid,'INSERT') as auth_insert,
        has_table_privilege('anon',c.oid,'SELECT') as anon_select,
        has_table_privilege('anon',c.oid,'INSERT') as anon_insert,
        has_table_privilege('service_role',c.oid,'SELECT') as service_select,
        has_table_privilege('service_role',c.oid,'INSERT') as service_insert
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='r' and c.relname=any($1::text[])
    `, [tablesPrivees])
    expect(aclTables.rows).toHaveLength(tablesPrivees.length)
    expect(aclTables.rows.every(ligne => ligne.relrowsecurity &&
      !ligne.auth_select && !ligne.auth_insert && !ligne.anon_select && !ligne.anon_insert)).toBe(true)
    expect(aclTables.rows.every(ligne => ligne.service_select && ligne.service_insert)).toBe(true)
    const sequencePrivee = await db.query(`
      select has_sequence_privilege('authenticated','public.encheck_planning_paie_verrous_historique_id_seq','USAGE') as auth_usage,
        has_sequence_privilege('anon','public.encheck_planning_paie_verrous_historique_id_seq','USAGE') as anon_usage,
        has_sequence_privilege('service_role','public.encheck_planning_paie_verrous_historique_id_seq','USAGE') as service_usage
    `)
    expect(sequencePrivee.rows[0]).toEqual({ auth_usage: false, anon_usage: false, service_usage: true })
  })

  it('prend le verrou salarié avant chaque garde qui lit une protection', () => {
    const contrats = [
      ['encheck_planning_case_verrou_exception_guard', 'pg_advisory_xact_lock', 'encheck_planning_jour_protege'],
      ['encheck_planning_case_verrou_attendance_guard', 'pg_advisory_xact_lock', 'encheck_planning_pointage_protege'],
      ['encheck_planning_titre_protection_guard', 'pg_advisory_xact_lock', 'encheck_planning_jour_protege'],
      ['encheck_planning_horaires_protection_guard', 'pg_advisory_xact_lock', 'encheck_planning_plage_protegee'],
      ['encheck_planning_verifier_modele_protege', 'pg_advisory_xact_lock', 'encheck_planning_plage_protegee'],
    ]
    for (const [nom, verrou, predicate] of contrats) {
      const definition = fonctionCandidate(nom)
      expect(definition.indexOf(verrou), nom).toBeGreaterThanOrEqual(0)
      expect(definition.indexOf(predicate), nom).toBeGreaterThan(definition.indexOf(verrou))
    }

    const confirmer = fonctionCandidate('encheck_planning_confirmer_v1')
    const indexVerrouConfirmation = confirmer.indexOf("perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'")
    const indexLectureAffectation = confirmer.indexOf('if not exists(select 1 from public.employee_schedules')
    const indexLectureProtection = confirmer.indexOf('encheck_planning_plage_protegee')
    expect(indexVerrouConfirmation).toBeGreaterThanOrEqual(0)
    expect(indexLectureAffectation).toBeGreaterThan(indexVerrouConfirmation)
    expect(indexLectureProtection).toBeGreaterThan(indexVerrouConfirmation)
  })

  it('limite la lecture des protections d’un manager à ses collaborateurs directs', async () => {
    await commeProprietaire(async () => {
      await db.query("update public.admins set role='manager' where id=$1", [ADMIN])
      await db.query(
        'insert into public.employees(id,enterprise_id,is_active,user_id) values($1,$2,true,$1)',
        [ADMIN, ENT],
      )
    })
    const jour = await dates(25)
    await attendEchec(() => db.query(
      'select public.encheck_planning_protections_lire($1,$2,$3::date,$3::date)',
      [ENT, EMP, jour.debut],
    ), '42501')

    await commeProprietaire(() => db.query(
      'update public.employees set manager_employee_id=$1 where id=$2', [ADMIN, EMP],
    ))
    const lecture = await db.query(
      'select public.encheck_planning_protections_lire($1,$2,$3::date,$3::date) data',
      [ENT, EMP, jour.debut],
    )
    expect(lecture.rows[0].data).toMatchObject({ complet: true, employee_id: EMP })
  })

  it('réserve le verrou Paie à l’admin et borne le verrou de case au manager direct', async () => {
    const jour = await dates(75)
    const periode = await dates(80, 1)
    await commeProprietaire(async () => {
      await db.query(
        "insert into public.admins(id,role,is_active,user_id,enterprise_id) values($1,'manager',true,$1,$2)",
        [MANAGER, ENT],
      )
      await db.query(
        'insert into public.employees(id,enterprise_id,is_active,user_id) values($1,$2,true,$1)',
        [MANAGER, ENT],
      )
    })
    await db.query("select set_config('test.admin',$1,true),set_config('test.uid',$1,true)", [MANAGER])

    await attendEchec(() => db.query(
      'select public.encheck_planning_paie_verrouiller_v1($1,$2,$3::date,$4::date,true,$5)',
      [ENT, EMP, periode.debut, periode.fin, 'Fermeture manager'],
    ), '42501')
    await attendEchec(() => db.query(
      'select public.encheck_planning_verrou_case_ecrire($1,$2,$3::date,true,$4::jsonb,null)',
      [ENT, EMP, jour.debut, JSON.stringify({ etat: 'repos' })],
    ), '42501')

    await commeProprietaire(() => db.query(
      'update public.employees set manager_employee_id=$1 where id=$2', [MANAGER, EMP],
    ))
    const verrouCase = await db.query(
      'select public.encheck_planning_verrou_case_ecrire($1,$2,$3::date,true,$4::jsonb,null) data',
      [ENT, EMP, jour.debut, JSON.stringify({ etat: 'repos' })],
    )
    expect(verrouCase.rows[0].data).toMatchObject({ enregistre: true, etat: 'verrouillee' })
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_paie_periode_verrous',
    ))).rows[0].n).toBe(0)
  })

  it('confirme une grille générale et invalide la confirmation après changement de source', async () => {
    const premiere = await dates(30, 2)
    const confirmee = await db.query(
      'select public.encheck_planning_confirmer_v1($1,$2,$3::date,$4::date) data',
      [ENT, EMP, premiere.debut, premiere.fin],
    )
    expect(confirmee.rows[0].data.etat).toBe('confirmee')
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_confirmations',
    ))).rows[0].n).toBe(1)

    await db.query(`update public.work_schedules set name='Grille modifiée' where id=$1`, [SCHEDULE])
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_confirmations',
    ))).rows[0].n).toBe(0)
    expect((await commeProprietaire(() => db.query(
      "select count(*)::int n from public.encheck_planning_confirmation_historique where action='invalider'",
    ))).rows[0].n).toBe(1)

    // L'affectation active fonctionne malgré l'absence de valide_du/valide_au.
    await db.query('insert into public.employee_schedules(employee_id,schedule_id,is_active) values($1,$2,true)', [EMP, SCHEDULE])
    const seconde = await dates(33, 2)
    await db.query('select public.encheck_planning_confirmer_v1($1,$2,$3::date,$4::date)', [ENT, EMP, seconde.debut, seconde.fin])
    await db.query('update public.employee_schedules set use_custom_hours=true where employee_id=$1', [EMP])
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_confirmations',
    ))).rows[0].n).toBe(0)
  })

  it('permet une couleur seule sous verrou paie sans débloquer les horaires ni invalider une confirmation', async () => {
    const periodeConfirmee = await dates(30, 2)
    await db.query(
      'insert into public.employee_schedules(employee_id,schedule_id,is_active) values($1,$2,true)',
      [EMP, SCHEDULE],
    )
    await db.query(
      'select public.encheck_planning_confirmer_v1($1,$2,$3::date,$4::date)',
      [ENT, EMP, periodeConfirmee.debut, periodeConfirmee.fin],
    )

    const periodeVerrouillee = await dates(40, 2)
    await db.query(
      'select public.encheck_planning_paie_verrouiller_v1($1,$2,$3::date,$4::date,true,$5)',
      [ENT, EMP, periodeVerrouillee.debut, periodeVerrouillee.fin, 'Clôture de la période'],
    )

    await db.query(
      `update public.employee_schedules
       set custom_day_colors=$1::jsonb, updated_at=now()
       where employee_id=$2`,
      [JSON.stringify({ [periodeVerrouillee.debut]: '#D97706' }), EMP],
    )
    expect((await commeProprietaire(() => db.query(
      'select custom_day_colors from public.employee_schedules where employee_id=$1', [EMP],
    ))).rows[0].custom_day_colors).toEqual({ [periodeVerrouillee.debut]: '#D97706' })
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_confirmations where employee_id=$1', [EMP],
    ))).rows[0].n).toBe(1)

    await attendEchec(() => db.query(
      'update public.employee_schedules set use_custom_hours=true where employee_id=$1', [EMP],
    ), '55000')
    await attendEchec(() => db.query(
      "update public.employee_schedules set custom_color='#123456' where employee_id=$1", [EMP],
    ), '55000')
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_confirmations where employee_id=$1', [EMP],
    ))).rows[0].n).toBe(1)
  })

  it('exige une confirmation serveur, refuse les verrous partiels et consomme le verrou exact', async () => {
    const passe = await dates(-1)
    await attendEchec(() => etablir(passe.debut, passe.fin, false), '22023')
    await attendEchec(() => db.query(
      'select public.encheck_paie_bulletin_etablir_v1($1,$2,$3::date,$4::date,$5::jsonb)',
      [ENT, EMP, passe.debut, passe.fin, JSON.stringify(photo(passe.debut, passe.fin))],
    ), '42501')

    const periode = await dates(40, 2)
    const verrou = await db.query(
      'select public.encheck_planning_paie_verrouiller_v1($1,$2,$3::date,$4::date,true,$5) data',
      [ENT, EMP, periode.debut, periode.fin, 'Clôture de la période'],
    )
    expect(verrou.rows[0].data.etat).toBe('verrouillee')

    const jourIntermediaire = (await db.query('select ($1::date+1)::text d', [periode.debut])).rows[0].d
    const verrouillageLu = (await db.query(
      'select public.encheck_planning_protections_lire($1,$2,$3::date,$3::date) data',
      [ENT, EMP, jourIntermediaire],
    )).rows[0].data
    expect(verrouillageLu.jours[0]).toMatchObject({ etat: 'verrouillee', niveau: 'vert' })
    expect(verrouillageLu.verrous_periode_supportes).toBe(true)
    await commeProprietaire(() => attendEchec(() => db.query(
      `insert into public.encheck_planning_bulletin_periodes(
        enterprise_id,employee_id,period_start,period_end,source_type,source_id
      ) values($1,$2,$3::date,$4::date,'archive','fixture-chevauchement')`,
      [ENT, EMP, periode.debut, jourIntermediaire],
    ), '55000'))

    await attendEchec(() => etablir(periode.debut, jourIntermediaire, true), '55000')
    const resultat = await etablir(periode.debut, periode.fin, true)
    expect(resultat.rows[0].data.etabli).toBe(true)
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_paie_periode_verrous where enterprise_id=$1 and employee_id=$2 and period_start=$3::date and period_end=$4::date',
      [ENT, EMP, periode.debut, periode.fin],
    ))).rows[0].n).toBe(0)
    expect((await commeProprietaire(() => db.query(
      "select count(*)::int n from public.encheck_planning_paie_verrous_historique where action='consomme' and period_start=$1::date and period_end=$2::date",
      [periode.debut, periode.fin],
    ))).rows[0].n).toBe(1)

    const jourCase = await dates(50)
    await commeProprietaire(() => db.query(
      `insert into public.encheck_planning_case_verrous(
        enterprise_id,employee_id,jour,instantane,verrouille_par
      ) values($1,$2,$3::date,'{"etat":"repos"}'::jsonb,$4)`,
      [ENT, EMP, jourCase.debut, ADMIN],
    ))
    await attendEchec(() => etablir(jourCase.debut, jourCase.fin, true), '55000')
  })

  it('n’autorise la correction paie qu’avec motif/confirmation et protège le pointage', async () => {
    const passe = await dates(-1)
    await etablir(passe.debut, passe.fin, true)

    await commeProprietaire(() => attendEchec(() => db.query(
      `insert into public.encheck_horaire_exception_datee(
        enterprise_id,employee_id,date_travail,etat,horaire,revision,modifie_par
      ) values($1,$2,$3::date,'repos',null,1,$4)`,
      [ENT, EMP, passe.debut, ADMIN],
    ), '55000'))

    await attendEchec(() => db.query(
      'select public.encheck_planning_exception_corriger_v1($1,$2,$3::date,0,$4,null,null,false)',
      [ENT, EMP, passe.debut, 'repos'],
    ), '22023')
    await attendEchec(() => db.query(
      'select public.encheck_planning_exception_corriger_v1($1,$2,$3::date,0,$4,null,$5,false)',
      [ENT, EMP, passe.debut, 'repos', 'Correction justifiée'],
    ), '22023')

    const correction = await db.query(
      'select public.encheck_planning_exception_corriger_v1($1,$2,$3::date,0,$4,null,$5,true) data',
      [ENT, EMP, passe.debut, 'repos', 'Correction justifiée'],
    )
    expect(correction.rows[0].data.enregistre).toBe(true)
    expect((await commeProprietaire(() => db.query(
      'select count(*)::int n from public.encheck_planning_exception_write_context',
    ))).rows[0].n).toBe(0)
    expect((await commeProprietaire(() => db.query(
      'select motif,bulletin_protege from public.encheck_planning_exception_historique where enterprise_id=$1 and employee_id=$2 and jour=$3::date',
      [ENT, EMP, passe.debut],
    ))).rows[0]).toEqual({ motif: 'Correction justifiée', bulletin_protege: true })

    await commeProprietaire(() => attendEchec(() => db.query(
      `insert into public.attendances(enterprise_id,employee_id,check_time,check_type)
       values($1,$2,($3::date+time '11:00') at time zone 'UTC','in')`,
      [ENT, EMP, passe.debut],
    ), '55000'))
    const lendemain = (await db.query('select ($1::date+1)::text d', [passe.debut])).rows[0].d
    await commeProprietaire(() => attendEchec(() => db.query(
      `insert into public.attendances(enterprise_id,employee_id,check_time,check_type)
       values($1,$2,($3::date+time '00:30') at time zone 'UTC','out')`,
      [ENT, EMP, lendemain],
    ), '55000'))

    const etat = (await db.query(
      'select public.encheck_planning_protections_lire($1,$2,$3::date,$3::date) data',
      [ENT, EMP, passe.debut],
    )).rows[0].data.jours[0]
    expect(etat).toMatchObject({ etat: 'etablie', niveau: 'rouge' })
  })

  it('sépare confirmation, historique et absence de protection dans le lecteur', async () => {
    const confirme = await dates(60)
    await db.query('select public.encheck_planning_confirmer_v1($1,$2,$3::date,$4::date)', [ENT, EMP, confirme.debut, confirme.fin])
    const historique = await dates(70)
    await db.exec('reset role')
    await db.query(
      `insert into public.encheck_planning_bulletin_periodes(
        enterprise_id,employee_id,period_start,period_end,source_type,source_id
      ) values($1,$2,$3::date,$3::date,'archive','fixture-archive')`,
      [ENT, EMP, historique.debut],
    )
    await db.exec('set local role authenticated')

    const resultat = (await db.query(
      'select public.encheck_planning_protections_lire($1,$2,$3::date,$4::date) data',
      [ENT, EMP, confirme.debut, historique.debut],
    )).rows[0].data
    const parDate = new Map(resultat.jours.map(jour => [jour.date, jour]))
    expect(parDate.get(confirme.debut)).toMatchObject({ etat: 'confirmee', niveau: 'bleu' })
    expect(parDate.get(historique.debut)).toMatchObject({ etat: 'historique_a_verifier', niveau: 'gris' })
    expect(parDate.get((await dates(65)).debut)).toMatchObject({ etat: 'libre', niveau: 'bleu' })
  })
})
