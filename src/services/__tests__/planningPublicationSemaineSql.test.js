import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261222120000_planning_semaine_publiee_espace_employe.sql', import.meta.url),
  'utf8',
)
const migrationLectureAdmin = readFileSync(
  new URL('../../../supabase/migrations/20261224130000_planning_publication_admin_lire.sql', import.meta.url),
  'utf8',
)
let db
const adminUser = '10000000-0000-4000-8000-000000000001'
const adminId = '11000000-0000-4000-8000-000000000001'
const employeeUser1 = '20000000-0000-4000-8000-000000000001'
const employeeUser2 = '20000000-0000-4000-8000-000000000002'
const employeeId1 = '21000000-0000-4000-8000-000000000001'
const employeeId2 = '21000000-0000-4000-8000-000000000002'
const enterpriseId = '30000000-0000-4000-8000-000000000001'

async function asUser(userId, role = 'authenticated') {
  await db.exec(`reset role; set request.jwt.claim.sub='${userId || ''}'`)
  if (role) await db.exec(`set role ${role}`)
}

const semaine = (debut) => Array.from({ length: 7 }, (_, index) => {
  const date = new Date(`${debut}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + index)
  return date.toISOString().slice(0, 10)
})

const plan = (employeeId, dates, heure = '08:00') => ({
  enterprise_id: enterpriseId,
  employee_id: employeeId,
  jours: dates.map((date, index) => {
    if (index === 0) return { date, etat: 'travail', debut: heure, fin: '16:00', pause: false, titre: 'Horaire du lundi' }
    if (index === 2) return {
      date, etat: 'travail', debut: heure === '08:00' ? '10:00' : '12:00', fin: '18:00', pause: true,
      pause_debut: '14:00', pause_fin: '14:30', titre: 'Horaire du mercredi',
    }
    return { date, etat: index === 1 ? 'repos' : 'sans_horaire' }
  }),
})

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.enterprises (id uuid primary key, module_planning boolean not null);
    create table public.admins (
      id uuid primary key, user_id uuid unique not null, enterprise_id uuid not null references public.enterprises(id),
      role text not null, is_active boolean not null
    );
    create table public.employees (
      id uuid primary key, user_id uuid unique, enterprise_id uuid not null references public.enterprises(id),
      is_active boolean not null, employee_portal_enabled boolean not null
    );
    create table public.encheck_planning_confirmations (
      enterprise_id uuid not null, employee_id uuid not null, period_start date not null, period_end date not null,
      confirmation_id uuid not null, confirme_par uuid not null, confirme_le timestamptz not null,
      primary key (enterprise_id, employee_id, period_start, period_end)
    );
    create table public.encheck_planning_confirmation_historique (
      id bigint generated always as identity primary key, enterprise_id uuid not null, employee_id uuid not null,
      period_start date not null, period_end date not null, confirmation_id uuid not null,
      action text not null, acteur uuid, motif text
    );
    create table public.protection_ranges (enterprise_id uuid, employee_id uuid, period_start date, period_end date);
    insert into public.enterprises values ('${enterpriseId}', true);
    insert into public.admins values ('${adminId}', '${adminUser}', '${enterpriseId}', 'admin', true);
    insert into public.employees values
      ('${employeeId1}', '${employeeUser1}', '${enterpriseId}', true, true),
      ('${employeeId2}', '${employeeUser2}', '${enterpriseId}', true, true);
    create function public.current_admin_id() returns uuid language sql stable security definer as $$
      select a.id from public.admins a where a.user_id = auth.uid() and a.is_active
    $$;
    create function public.get_current_employee() returns table(employee_id uuid, enterprise_id uuid)
      language sql stable security definer as $$
        select e.id, e.enterprise_id from public.employees e
        where e.user_id = auth.uid() and e.is_active and e.employee_portal_enabled
      $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_fiche_planning_autorise(uuid, text) returns boolean language sql stable as $$ select true $$;
    create function public.encheck_planning_manager_cible_autorise(uuid, uuid) returns boolean language sql stable as $$ select true $$;
    create function public.encheck_planning_plage_protegee(uuid, uuid, date, date) returns boolean
      language sql stable as $$
        select exists(select 1 from public.protection_ranges p
          where p.enterprise_id = $1 and p.employee_id = $2 and p.period_start <= $4 and p.period_end >= $3)
      $$;
    create function public.encheck_planning_confirmation_invalider(uuid, uuid, date, date, text) returns void
      language plpgsql as $$
      begin
        delete from public.encheck_planning_confirmations
        where enterprise_id = $1 and employee_id = $2 and period_start <= $4 and period_end >= $3;
      end $$;
  `)
  await db.exec(migration)
  await db.exec(migrationLectureAdmin)
}, 30000)

afterAll(async () => { await db?.close() })

describe('publication SQL des semaines dans les espaces employés', () => {
  it('publie des heures différentes par jour et ne montre à chacun que son planning', async () => {
    const dates = semaine('2026-11-09')
    const plannings = [plan(employeeId1, dates, '08:00'), plan(employeeId2, dates, '10:00')]
    await asUser(adminUser)
    const { rows } = await db.query(
      'select public.encheck_planning_semaine_publier_v1($1::date,$2::date,$3::jsonb) as result',
      [dates[0], dates[6], JSON.stringify(plannings)],
    )
    expect(rows[0].result).toMatchObject({ enregistre: true, complet: true, nombre_employes: 2 })
    expect(rows[0].result.publications).toHaveLength(2)
    await asUser(adminUser, null)
    const { rows: published } = await db.query(`
      select employee_id, revision, jours->0->>'debut' as debut, jours->2->>'debut' as mercredi,
             jours->2->>'pause_debut' as pause_debut, jours->2->>'pause_fin' as pause_fin
      from public.encheck_planning_semaine_publiee order by employee_id
    `)
    expect(published).toEqual([
      { employee_id: employeeId1, revision: 1, debut: '08:00', mercredi: '10:00', pause_debut: '14:00', pause_fin: '14:30' },
      { employee_id: employeeId2, revision: 1, debut: '10:00', mercredi: '12:00', pause_debut: '14:00', pause_fin: '14:30' },
    ])
    const { rows: confirmations } = await db.query('select count(*)::int as count from public.encheck_planning_confirmations')
    expect(confirmations[0].count).toBe(2)
    await asUser(adminUser)
    const { rows: adminSnapshot } = await db.query(
      'select public.encheck_planning_publications_admin_lire($1::date,$2::date,$3::jsonb) as result',
      [dates[0], dates[6], JSON.stringify([{ enterprise_id: enterpriseId, employee_id: employeeId1 }])],
    )
    expect(adminSnapshot[0].result.publications).toHaveLength(1)
    expect(adminSnapshot[0].result.publications[0]).toMatchObject({ employee_id: employeeId1, revision: 1 })

    await asUser(employeeUser1)
    const { rows: own } = await db.query(
      'select public.encheck_employee_planning_publications_lire($1::date,$2::date) as result',
      [dates[0], dates[6]],
    )
    expect(own[0].result.jours).toHaveLength(7)
    expect(own[0].result.jours[0]).toMatchObject({ date: dates[0], debut: '08:00', revision: 1 })
    expect(own[0].result.jours[1]).toMatchObject({ date: dates[1], etat: 'repos' })
    expect(own[0].result.jours[2]).toMatchObject({
      date: dates[2], debut: '10:00', fin: '18:00', pause: true, pause_debut: '14:00', pause_fin: '14:30',
    })

    // L’invalidation d’une confirmation source ne doit pas effacer le dernier
    // instantané déjà publié dans « Mes horaires ».
    await asUser(adminUser, null)
    await db.query(
      'select public.encheck_planning_confirmation_invalider($1::uuid,$2::uuid,$3::date,$4::date,$5::text)',
      [enterpriseId, employeeId1, dates[0], dates[6], 'Affectation récurrente modifiée'],
    )
    await asUser(employeeUser1)
    const { rows: snapshotAfterSourceChange } = await db.query(
      'select public.encheck_employee_planning_publications_lire($1::date,$2::date) as result',
      [dates[0], dates[6]],
    )
    expect(snapshotAfterSourceChange[0].result.jours).toHaveLength(7)
    expect(snapshotAfterSourceChange[0].result.jours[0]).toMatchObject({ date: dates[0], debut: '08:00', revision: 1 })

    await asUser(employeeUser2)
    const { rows: other } = await db.query(
      'select public.encheck_employee_planning_publications_lire($1::date,$2::date) as result',
      [dates[0], dates[6]],
    )
    expect(other[0].result.jours[0]).toMatchObject({ date: dates[0], debut: '10:00' })
    await expect(db.query(
      'select public.encheck_employee_planning_publications_lire($1::date,$2::date) as result',
      [dates[0], dates[6]],
    )).resolves.toBeTruthy()
  })

  it('republication révise le snapshot et conserve les versions dans l’historique', async () => {
    const dates = semaine('2026-11-16')
    await asUser(adminUser)
    for (const heure of ['08:00', '09:00']) {
      await db.query(
        'select public.encheck_planning_semaine_publier_v1($1::date,$2::date,$3::jsonb)',
        [dates[0], dates[6], JSON.stringify([plan(employeeId1, dates, heure)])],
      )
    }
    await asUser(adminUser, null)
    const { rows: current } = await db.query(`
      select revision, jours->0->>'debut' as debut
      from public.encheck_planning_semaine_publiee where employee_id='${employeeId1}' and period_start='${dates[0]}'
    `)
    expect(current[0]).toEqual({ revision: 2, debut: '09:00' })
    const { rows: history } = await db.query(`
      select revision, jours->0->>'debut' as debut from public.encheck_planning_semaine_publiee_historique
      where employee_id='${employeeId1}' and period_start='${dates[0]}' order by revision
    `)
    expect(history).toEqual([{ revision: 1, debut: '08:00' }, { revision: 2, debut: '09:00' }])
  })

  it('refuse une écriture partielle si une date de l’un des employés est protégée', async () => {
    const dates = semaine('2026-11-23')
    await asUser(adminUser, null)
    await db.query(
      'insert into public.protection_ranges values ($1,$2,$3::date,$4::date)',
      [enterpriseId, employeeId2, dates[2], dates[2]],
    )
    await asUser(adminUser)
    await expect(db.query(
      'select public.encheck_planning_semaine_publier_v1($1::date,$2::date,$3::jsonb)',
      [dates[0], dates[6], JSON.stringify([plan(employeeId1, dates), plan(employeeId2, dates)])],
    )).rejects.toThrow('protégée par la Paie')
    await asUser(adminUser, null)
    const { rows } = await db.query(`
      select count(*)::int as count from public.encheck_planning_semaine_publiee where period_start='${dates[0]}'
    `)
    expect(rows[0].count).toBe(0)
  })

  it('refuse un client employé comme auteur et n’expose pas les tables directement', async () => {
    const dates = semaine('2026-11-30')
    await asUser(employeeUser1)
    await expect(db.query(
      'select public.encheck_planning_semaine_publier_v1($1::date,$2::date,$3::jsonb)',
      [dates[0], dates[6], JSON.stringify([plan(employeeId1, dates)])],
    )).rejects.toThrow('Accès Planning non autorisé')
    await asUser(adminUser, null)
    const { rows } = await db.query(`
      select has_table_privilege('authenticated','public.encheck_planning_semaine_publiee','select') as table_read,
             has_table_privilege('authenticated','public.encheck_planning_semaine_publiee_historique','select') as history_read,
             has_function_privilege('anon','public.encheck_planning_semaine_publier_v1(date,date,jsonb)','execute') as anon_write,
             has_function_privilege('authenticated','public.encheck_employee_planning_publications_lire(date,date)','execute') as employee_read
    `)
    expect(rows[0]).toEqual({ table_read: false, history_read: false, anon_write: false, employee_read: true })
  })
})
