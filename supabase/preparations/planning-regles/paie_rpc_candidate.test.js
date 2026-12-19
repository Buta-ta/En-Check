import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// Smoke test isolé des nouvelles RPC du candidat de migration. Les fonctions
// métier sont extraites du fichier candidat, mais les tables de base et Auth
// sont fictives : ce test ne valide ni une migration installée, ni RLS/Auth
// réels, ni le calcul de paie faisant autorité.
const migration = readFileSync('supabase/migrations/20261220000001_planning_exception_dates_et_protection_bulletins.sql', 'utf8')
const archiveMigration = readFileSync('supabase/migrations/20261219033300_employee_payslips_archive_access_hardening.sql', 'utf8')
const ENT = '10000000-0000-0000-0000-000000000001'
const ADMIN = '20000000-0000-0000-0000-000000000001'
const EMP = '30000000-0000-0000-0000-000000000001'
const SIGNATURES = [
  'public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb)',
  'public.encheck_paie_etablissements_lire_v1(uuid,date,date)',
  'public.encheck_paie_etablissement_remettre_v1(uuid,uuid)',
]
let db

function extraireFonction(nom) {
  const fonction = migration.match(new RegExp(
    `create (?:or replace )?function public\\.${nom}\\([\\s\\S]*?end \\$\\$;`, 'i',
  ))
  if (!fonction) throw new Error(`Fonction candidate absente : ${nom}`)
  return fonction[0].replace(/^create function /i, 'create or replace function ')
}

function extraireTable(nom) {
  const table = migration.match(new RegExp(
    `create table if not exists public\\.${nom}\\s*\\([\\s\\S]*?\\n\\);`, 'i',
  ))
  if (!table) throw new Error(`Table candidate absente : ${nom}`)
  return table[0]
}

function extraireAcl(type, preposition) {
  const index = migration.toLowerCase().lastIndexOf(`${type} ${type === 'revoke' ? 'all' : 'execute'} on function`)
  if (index < 0) throw new Error(`Bloc ${type} des RPC candidat absent`)
  const bloc = migration.slice(index).match(new RegExp(
    `${type} ${type === 'revoke' ? 'all' : 'execute'} on function([\\s\\S]*?)\\s+${preposition}\\s+([^;]+);`, 'i',
  ))
  if (!bloc) throw new Error(`Bloc ${type} des RPC candidat illisible`)
  return {
    signatures: [...bloc[1].matchAll(/public\.[a-z_][\w]*\([^)]*\)/gi)].map(([signature]) => signature),
    roles: bloc[2].split(',').map(role => role.trim().toLowerCase()),
  }
}

function extraireAclArchive(source = archiveMigration) {
  const statements = source.replace(/^\s*--.*$/gm, '').split(';')
  const revoke = statements.find(statement => statement.toLowerCase().includes(
    'revoke all privileges on table public.employee_payslips_archive',
  ))
  const grant = statements.find(statement => statement.toLowerCase().includes(
    'grant select on table public.employee_payslips_archive',
  ))
  if (!revoke || !grant) throw new Error('ACL de l’archive absentes ou incomplètes')
  return `${revoke.trim()};\n${grant.trim()};`
}


function extrairePolicyArchive(source = archiveMigration) {
  const sql = source.replace(/^\s*--.*$/gm, '')
  const rls = sql.match(/alter table public\.employee_payslips_archive enable row level security\s*;/i)
  const debut = sql.toLowerCase().indexOf('create policy employee_payslips_archive_admin_only')
  const fin = sql.indexOf(';', debut)
  if (!rls || debut < 0 || fin < 0) throw new Error('Protection RLS restrictive d’archive absente ou incomplète')
  return `${rls[0]}\n${sql.slice(debut, fin + 1)}`
}

async function codeEchec(action) {
  await db.exec('savepoint essai')
  let erreur
  try { await action() } catch (error) { erreur = error }
  if (!erreur) {
    await db.exec('release savepoint essai')
    throw new Error('Refus attendu, mais opération réussie')
  }
  await db.exec('rollback to savepoint essai; release savepoint essai')
  return erreur.code
}

async function contexte({ auth = 'oui', access = 'oui', channel = 'oui', mfa = 'oui', custom = 'non' } = {}) {
  await db.query(
    "select set_config('test.auth',$1,true),set_config('test.access',$2,true),set_config('test.channel',$3,true),set_config('test.mfa',$4,true),set_config('test.custom',$5,true)",
    [auth, access, channel, mfa, custom],
  )
}

function photographie(overrides = {}) {
  return {
    enterprise_id: ENT,
    employee_id: EMP,
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    currency: 'XOF',
    gross_salary: 100000,
    net_salary: 90000,
    total_earnings: 100000,
    total_deductions: 10000,
    worked_days: 22,
    worked_hours: 176,
    overtime_hours: 0,
    overtime_amount: 0,
    absence_days: 0,
    taxable_income: 100000,
    income_tax: 0,
    employee_contributions: 10000,
    employer_contributions: 5000,
    bonuses_total: 0,
    deductions_total: 10000,
    details: { taxation: { impot_a_verifier: false } },
    ...overrides,
  }
}

async function etablir(photo = photographie()) {
  return db.query(
    'select public.encheck_paie_bulletin_etablir_v1($1,$2,$3,$4,$5::jsonb) data',
    [ENT, EMP, photo.period_start, photo.period_end, JSON.stringify(photo)],
  )
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select '${ADMIN}'::uuid $$;
    create table public.admins(id uuid primary key, is_active boolean, role text);
    create table public.enterprises(id uuid primary key);
    create table public.employees(id uuid primary key, enterprise_id uuid);
    insert into public.admins values ('${ADMIN}',true,'admin');
    insert into public.enterprises values ('${ENT}');
    insert into public.employees values ('${EMP}','${ENT}');
    create table public.employee_payslips(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid not null, employee_id uuid not null,
      period_start date not null, period_end date not null, currency text not null,
      gross_salary numeric not null, net_salary numeric not null, total_earnings numeric, total_deductions numeric,
      worked_days numeric, worked_hours numeric, overtime_hours numeric, overtime_amount numeric,
      absence_days numeric, taxable_income numeric, income_tax numeric, employee_contributions numeric,
      employer_contributions numeric, bonuses_total numeric, deductions_total numeric, details jsonb,
      is_deleted boolean default false, deleted_at timestamptz, deleted_by uuid, sent_by uuid, status text, sent_at timestamptz,
      est_vivant boolean default true
    );
    create table public.employee_payslips_archive(id uuid primary key default gen_random_uuid(), ligne jsonb not null);
    create function public.current_admin_id() returns uuid language sql stable as $$
      select case when current_setting('test.auth',true)='oui' then '${ADMIN}'::uuid else null end $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select case when current_setting('test.custom',true)='oui' then '${ADMIN}'::uuid else null end $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$
      select current_setting('test.channel',true)='oui' $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$
      select current_setting('test.mfa',true)='oui' $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$
      select current_setting('test.access',true)='oui' $$;
  `)

  await db.exec(`
    create policy employee_payslips_archive_lecture on public.employee_payslips_archive
      for select to authenticated using (true);
  `)
  await db.exec(archiveMigration)

  await db.exec(extraireTable('encheck_planning_bulletin_periodes'))
  await db.exec(extraireTable('encheck_paie_bulletins_etablis'))
  await db.exec(extraireTable('encheck_paie_bulletins_remis'))
  await db.exec(extraireFonction('encheck_planning_periode_bulletin_proteger'))
  await db.exec(extraireFonction('encheck_planning_paie_verrou_avant'))
  await db.exec(extraireFonction('encheck_planning_paie_verrou_apres'))
  await db.exec(extraireFonction('encheck_paie_evenement_immuable'))
  await db.exec(extraireFonction('encheck_paie_bulletin_etablir_v1'))
  await db.exec(extraireFonction('encheck_paie_etablissements_lire_v1'))
  await db.exec(extraireFonction('encheck_paie_etablissement_remettre_v1'))
  await db.exec(`alter table public.encheck_paie_bulletins_etablis enable row level security;
    alter table public.encheck_paie_bulletins_remis enable row level security;
    revoke all on public.encheck_paie_bulletins_etablis,public.encheck_paie_bulletins_remis from public,anon,authenticated;
    create trigger test_payslip_guard_before before insert or update or delete on public.employee_payslips
      for each row execute function public.encheck_planning_paie_verrou_avant();
    create trigger test_payslip_guard_after after insert or update or delete on public.employee_payslips
      for each row execute function public.encheck_planning_paie_verrou_apres();
    create trigger test_established_immutable before update or delete on public.encheck_paie_bulletins_etablis
      for each row execute function public.encheck_paie_evenement_immuable();
    create trigger test_remitted_immutable before update or delete on public.encheck_paie_bulletins_remis
      for each row execute function public.encheck_paie_evenement_immuable();`)

  const blocRevoke = extraireAcl('revoke', 'from')
  const blocGrant = extraireAcl('grant', 'to')
  const paieRevoke = blocRevoke.signatures.filter(signature => signature.toLowerCase().includes('.encheck_paie_'))
  const paieGrant = blocGrant.signatures.filter(signature => signature.toLowerCase().includes('.encheck_paie_'))
  expect(paieRevoke.map(signature => signature.toLowerCase()).sort()).toEqual([...SIGNATURES].sort())
  expect(paieGrant.map(signature => signature.toLowerCase()).sort()).toEqual([...SIGNATURES].sort())
  expect(blocRevoke.roles).toEqual(['public', 'anon', 'authenticated'])
  expect(blocGrant.roles).toEqual(['authenticated'])
  // Exécute pour les fonctions extraites les signatures et rôles réellement
  // déclarés dans les ACL de la migration candidate.
  await db.exec(`revoke all on function ${paieRevoke.join(',')} from ${blocRevoke.roles.join(',')};
    grant execute on function ${paieGrant.join(',')} to ${blocGrant.roles.join(',')};`)
})

afterAll(async () => db.close())
beforeEach(async () => {
  await db.exec('begin')
  await contexte()
  await db.exec('set local role authenticated')
})
afterEach(async () => db.exec('rollback'))

describe('RPC Paie extraites du candidat, avec Auth simulé et sans calculs réels', () => {
  it('garde le durcissement d’archive identique dans le correctif autonome et le candidat Planning', () => {
    const normaliser = source => source.toLowerCase().replace(/\s+/g, ' ').replace(/\s+\(/g, '(').replace(/\(\s+/g, '(').replace(/\s*\)/g, ')').trim()
    expect(normaliser(extraireAclArchive(migration))).toBe(normaliser(extraireAclArchive(archiveMigration)))
    expect(normaliser(extrairePolicyArchive(migration))).toBe(normaliser(extrairePolicyArchive(archiveMigration)))
    expect(extrairePolicyArchive(archiveMigration).toLowerCase()).toContain('public.encheck_mfa_access_allowed() is true')
    expect(extrairePolicyArchive(archiveMigration).toLowerCase()).not.toContain("auth.jwt()->>'aal'='aal2'")
  })

  it('accorde EXECUTE seulement à authenticated et ne donne aucun accès direct aux photographies', async () => {
    const droits = await db.query(`select
      has_function_privilege('authenticated','${SIGNATURES[0]}','execute') as etablir,
      has_function_privilege('authenticated','${SIGNATURES[1]}','execute') as lire,
      has_function_privilege('authenticated','${SIGNATURES[2]}','execute') as remettre,
      has_function_privilege('anon','${SIGNATURES[0]}','execute') as anon_etablir,
      has_table_privilege('authenticated','public.encheck_paie_bulletins_etablis','select') as lire_table`)
    expect(droits.rows[0]).toEqual({
      etablir: true, lire: true, remettre: true, anon_etablir: false, lire_table: false,
    })
  })

  it('révoque les privilèges d’archive qui contournent RLS tout en gardant SELECT pour authenticated', async () => {
    await db.exec('reset role')
    await db.exec('grant all privileges on table public.employee_payslips_archive to anon,authenticated')
    await db.exec(extraireAclArchive())
    const droits = await db.query(`select
      has_table_privilege('anon','public.employee_payslips_archive','SELECT') as anon_select,
      has_table_privilege('anon','public.employee_payslips_archive','INSERT') as anon_insert,
      has_table_privilege('anon','public.employee_payslips_archive','UPDATE') as anon_update,
      has_table_privilege('anon','public.employee_payslips_archive','DELETE') as anon_delete,
      has_table_privilege('anon','public.employee_payslips_archive','TRUNCATE') as anon_truncate,
      has_table_privilege('anon','public.employee_payslips_archive','TRIGGER') as anon_trigger,
      has_table_privilege('anon','public.employee_payslips_archive','REFERENCES') as anon_references,
      has_table_privilege('authenticated','public.employee_payslips_archive','SELECT') as auth_select,
      has_table_privilege('authenticated','public.employee_payslips_archive','INSERT') as auth_insert,
      has_table_privilege('authenticated','public.employee_payslips_archive','UPDATE') as auth_update,
      has_table_privilege('authenticated','public.employee_payslips_archive','DELETE') as auth_delete,
      has_table_privilege('authenticated','public.employee_payslips_archive','TRUNCATE') as auth_truncate,
      has_table_privilege('authenticated','public.employee_payslips_archive','TRIGGER') as auth_trigger,
      has_table_privilege('authenticated','public.employee_payslips_archive','REFERENCES') as auth_references`)
    expect(droits.rows[0]).toEqual({
      anon_select: false, anon_insert: false, anon_update: false, anon_delete: false,
      anon_truncate: false, anon_trigger: false, anon_references: false,
      auth_select: true, auth_insert: false, auth_update: false, auth_delete: false,
      auth_truncate: false, auth_trigger: false, auth_references: false,
    })
  })

  it('restreint la lecture directe de l’archive aux admins dans le canal autorisé avec MFA', async () => {
    await db.exec('reset role')
    await db.exec('drop policy if exists employee_payslips_archive_admin_only on public.employee_payslips_archive')
    await db.exec(`grant select on public.admins,public.employee_payslips_archive to authenticated;
      create policy employee_payslips_archive_lecture_test on public.employee_payslips_archive
        for select to authenticated using (true);`)
    await db.exec(extrairePolicyArchive())
    await db.exec(`insert into public.employee_payslips_archive(ligne)
      values ('{"enterprise_id":"${ENT}"}'::jsonb);
      set local role authenticated;`)
    const nombreVisible = async () => (await db.query(
      'select count(*)::int n from public.employee_payslips_archive',
    )).rows[0].n
    expect(await nombreVisible()).toBe(1)
    await contexte({ mfa: 'non' }); expect(await nombreVisible()).toBe(0)
    await contexte({ channel: 'non' }); expect(await nombreVisible()).toBe(0)
    await contexte({ access: 'non' }); expect(await nombreVisible()).toBe(0)
    await contexte({ custom: 'oui' }); expect(await nombreVisible()).toBe(0)
    await contexte({ auth: 'non' }); expect(await nombreVisible()).toBe(0)
    await contexte()
    await db.exec("reset role; update public.admins set role='manager'; set local role authenticated")
    expect(await nombreVisible()).toBe(0)
  })

  it('établit, relit et remet une seule photographie; la remise répétée est idempotente', async () => {
    const cree = (await etablir()).rows[0].data
    expect(cree).toMatchObject({ employee_id: EMP, etabli: true })
    const lecture = await db.query(
      'select public.encheck_paie_etablissements_lire_v1($1,$2,$3) data',
      [ENT, '2026-10-01', '2026-10-31'],
    )
    const item = lecture.rows[0].data.etablissements[0]
    expect(lecture.rows[0].data.etablissements).toHaveLength(1)
    expect(item.photographie.gross_salary).toBe(100000)
    const remise = await db.query(
      'select public.encheck_paie_etablissement_remettre_v1($1,$2) data', [ENT, item.id],
    )
    expect(remise.rows[0].data).toMatchObject({ employee_id: EMP, remis: true, deja_remis: false })
    const nouvelleTentative = await db.query(
      'select public.encheck_paie_etablissement_remettre_v1($1,$2) data', [ENT, item.id],
    )
    expect(nouvelleTentative.rows[0].data).toMatchObject({ remis: true, deja_remis: true })
    await db.exec('reset role')
    const fiches = await db.query('select count(*)::int n from public.employee_payslips')
    expect(fiches.rows[0].n).toBe(1)
  })

  it('refuse les montants non numériques, les identités incohérentes et les doublons de période', async () => {
    expect(await codeEchec(() => etablir(photographie({ gross_salary: '100000' })))).toBe('22023')
    expect(await codeEchec(() => etablir(photographie({ employee_id: '30000000-0000-0000-0000-000000000009' })))).toBe('22023')
    await etablir()
    expect(await codeEchec(() => etablir())).toBe('23505')
  })

  it('refuse l’absence d’identité, d’accès entreprise, de canal ou de MFA', async () => {
    await contexte({ auth: 'non' })
    expect(await codeEchec(() => etablir())).toBe('42501')
    await contexte({ access: 'non' })
    expect(await codeEchec(() => etablir())).toBe('42501')
    await contexte({ channel: 'non' })
    expect(await codeEchec(() => etablir())).toBe('42501')
    await contexte({ mfa: 'non' })
    expect(await codeEchec(() => etablir())).toBe('42501')
  })

  it('refuse la Paie si une session admin active porte un rôle NULL', async () => {
    await db.exec('reset role')
    await db.exec("update public.admins set role='admin'")
    await db.exec('set local role authenticated')
    const etablissement = (await etablir()).rows[0].data

    await db.exec('reset role')
    await db.exec('update public.admins set role=null')
    await db.exec('set local role authenticated')
    expect(await codeEchec(() => etablir())).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_paie_etablissements_lire_v1($1,$2::date,$3::date)',
      [ENT, '2026-10-01', '2026-10-31'],
    ))).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_paie_etablissement_remettre_v1($1,$2)', [ENT, etablissement.id],
    ))).toBe('42501')
  })

  it('refuse les mutations directes d’une photographie établie', async () => {
    await etablir()
    await db.exec('reset role')
    expect(await codeEchec(() => db.exec(`update public.encheck_paie_bulletins_etablis set photographie='{}'::jsonb`))).toBe('55000')
  })
})
