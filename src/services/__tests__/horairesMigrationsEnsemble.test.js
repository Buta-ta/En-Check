import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent='10000000-0000-0000-0000-000000000001'
const emp='20000000-0000-0000-0000-000000000001'
const mod='30000000-0000-0000-0000-000000000001'
const admin='40000000-0000-0000-0000-000000000001'
let db, futur
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table admin_permission_rpc_reviews(name text primary key, fingerprint text not null);
    create table admin_permission_public_rpc_reviews(signature text primary key, fingerprint text not null, review_note text not null);
    create table enterprises(id uuid primary key, module_planning boolean, timezone text, is_active boolean default true);
    create table employees(id uuid primary key, enterprise_id uuid, is_active boolean default true);
    create table work_schedules(id uuid primary key, enterprise_id uuid, name text, start_time time, end_time time, work_days int[], has_break boolean, break_start time, break_end time, is_active boolean, is_default boolean, valide_du date, valide_au date);
    create table employee_schedules(id uuid primary key, employee_id uuid references employees on delete cascade, schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time time, custom_end_time time, custom_work_days int[], custom_has_break boolean, custom_break_start time, custom_break_end time);
    create function current_admin_id() returns uuid language sql stable as $$ select '${admin}'::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p='${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select false $$;
    insert into enterprises(id,module_planning,timezone) values ('${ent}',true,'Africa/Porto-Novo');
    insert into employees(id,enterprise_id) values ('${emp}','${ent}');
    insert into work_schedules values ('${mod}','${ent}','Matin','08:00','16:00',array[1,2,3,4,5],false,null,null,true,true,null,null);
    insert into employee_schedules values ('50000000-0000-0000-0000-000000000001','${emp}','${mod}',true,false,null,null,null,null,null,null);`)
  for (const name of [
    '20261215212551_fiche_horaire_lecture.sql', '20261220130000_observation_horaires.sql',
    '20261220140000_horaires_versions_fondation.sql', '20261220150000_horaires_versions_lecture.sql',
    '20261220160000_horaires_versions_periode.sql', '20261220170000_horaires_affecter_fondation.sql',
    '20261220180000_horaires_garde_anciennes_ecritures.sql', '20261220190000_horaires_choix_lecture.sql',
  ]) await db.exec(readFileSync(`${name.startsWith('20261220') ? 'supabase/preparations/horaires' : 'supabase/migrations'}/${name}`, 'utf8'))
  // Contrôleurs de jeton simulés ici ; le contrat réel est testé séparément
  // dans pointageBorneSql.test.js avec les véritables fonctions de session.
  await db.exec(`create function encheck_employe_profil(text) returns jsonb language sql as $$ select jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${ent}')) $$;
    create function encheck_borne_scope(text) returns jsonb language sql as $$ select jsonb_build_object('ok',true,'enterprise_id','${ent}') $$;`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261220200000_horaires_versions_acces_pointage.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220210000_horaires_garde_insert_retroactif.sql', 'utf8'))
  futur=(await db.query("select ((clock_timestamp() at time zone 'Africa/Porto-Novo')::date+2)::text as jour")).rows[0].jour
})
afterAll(async () => { await db.close() })
describe('migrations horaires locales assemblées', () => {
  it('ne convertit pas la photographie observée en historique métier', async () => {
    expect((await db.query('select count(*)::int as n from encheck_horaire_journal')).rows[0].n).toBe(2)
    const row=(await db.query('select encheck_horaire_version_lire($1,$2,$3) as r',[ent,emp,futur])).rows[0].r
    expect(row).toEqual({ etat:'inconnu' })
  })
  it('ne modifie pas la source ancienne en préparant une décision personnelle', async () => {
    const details={ debut:'09:00',fin:'18:00',jours:[1,2,3,4,5,6,7],pause:false }
    const result=(await db.query("select encheck_horaire_affecter_preparer($1,$2,$3,'habituel','personnel',null,$4,null) as r",[ent,emp,futur,details])).rows[0].r
    expect(result.id).toMatch(/^\d+$/)
    expect((await db.query('select schedule_id,use_custom_hours from employee_schedules where employee_id=$1',[emp])).rows[0]).toEqual({ schedule_id:mod, use_custom_hours:false })
    const r=(await db.query('select encheck_horaire_version_lire($1,$2,$3) as r',[ent,emp,futur])).rows[0].r
    expect(r).toMatchObject({ etat:'connu',mode:'personnel',debut:'09:00:00' })
  })
  it('lit la même décision depuis les contrats salarié et borne', async () => {
    const personne=(await db.query('select encheck_horaires_versions_ma_session($1,$2,$2) as r',['session',futur])).rows[0].r
    const borne=(await db.query('select encheck_horaires_versions_ma_borne($1,$2,$3,$3) as r',['borne',emp,futur])).rows[0].r
    expect(personne.jours[0].horaire).toMatchObject({etat:'connu',mode:'personnel',debut:'09:00:00'})
    expect(borne.jours).toEqual(personne.jours)
  })
  it('ferme toutes les tables privées même après un grant et une politique permissive accidentels', async () => {
    const tables=['encheck_horaire_journal','encheck_horaire_journal_couverture','encheck_horaire_modele_version','encheck_horaire_general_version','encheck_horaire_affectation_version']
    await db.exec('begin')
    try {
      for (const table of tables) {
        const policies=await db.query(`select count(*)::int as n from pg_policy where polrelid='public.${table}'::regclass and polname in ('encheck_custom_read','encheck_custom_create','encheck_custom_update','encheck_custom_delete') and not polpermissive`)
        expect(policies.rows[0].n).toBe(4)
        await db.exec(`grant select,insert,update,delete on ${table} to authenticated; create policy test_trop_large on ${table} for all to authenticated using (true) with check (true)`)
        await db.exec('set local role authenticated')
        expect((await db.query(`select count(*)::int as n from ${table}`)).rows[0].n).toBe(0)
        expect((await db.query(`delete from ${table}`)).affectedRows).toBe(0)
        if (table === 'encheck_horaire_journal_couverture') {
          await db.exec('savepoint refus')
          await expect(db.query(`insert into ${table}(singleton, observation_depuis) values(false, now())`)).rejects.toThrow('row-level security')
          await db.exec('rollback to refus')
        }
        await db.exec('reset role')
      }
    } finally { await db.exec('rollback') }
  })
  it('enregistre exactement les empreintes des deux contrats de pointage', async () => {
    const rows=await db.query(`select p.proname, r.fingerprint=md5(pg_get_functiondef(p.oid)) as correct,
      a.fingerprint=md5(pg_get_functiondef(p.oid)) as auth_correct
      from pg_proc p join admin_permission_public_rpc_reviews r on r.signature=p.oid::regprocedure::text
      join admin_permission_rpc_reviews a on a.name=p.proname
      where p.proname in ('encheck_horaires_versions_ma_session','encheck_horaires_versions_ma_borne') order by p.proname`)
    expect(rows.rows).toEqual([
      {proname:'encheck_horaires_versions_ma_borne',correct:true,auth_correct:true},
      {proname:'encheck_horaires_versions_ma_session',correct:true,auth_correct:true},
    ])
  })
  it('permet une lecture authentifiée contrôlée, mais refuse l’écriture client', async () => {
    await db.exec('set role authenticated')
    try {
      const lecture=(await db.query('select encheck_horaire_versions_lire_periode($1,$2,$3,$3) as r',[ent,emp,futur])).rows[0].r
      expect(lecture.jours[0].horaire.mode).toBe('personnel')
      await expect(db.query("select encheck_horaire_affecter_preparer($1,$2,$3,'jour','general',null,null,null)",[ent,emp,futur])).rejects.toThrow()
    } finally { await db.exec('reset role') }
  })
})
