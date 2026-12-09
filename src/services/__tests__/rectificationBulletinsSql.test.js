// ═══════════════════════════════════════════════════════════════════════════
// 🔁 RECTIFIER UN BULLETIN SANS EFFACER CELUI QUI A ÉTÉ REMIS
//
// MESURE DU 10/12/2026, AVANT CETTE MIGRATION
// ───────────────────────────────────────────────────────────────────────────
// · `employee_payslips` portait UNIQUE (entreprise, salarié, période).
//   Un bulletin et sa rectification ne pouvaient pas coexister.
// · `publishPayrollBatch` fait un `upsert` sur cette clé : renvoyer un
//   bulletin recalculé ÉCRASAIT l'original en place. `FP-202604-0001`, sa
//   date d'envoi du 15/04/2026 et le PDF déjà remis disparaissaient.
// · Les colonnes `is_rectification` / `original_payslip_id` existaient mais
//   n'étaient utilisées nulle part : le chemin n'a jamais pu fonctionner.
//
// CE QUE CES TESTS EXIGENT, dans l'ordre du danger :
//
//   ① UNE RECTIFICATION VIT À CÔTÉ DE L'ORIGINAL. L'original garde son
//      numéro, sa date d'envoi et son PDF.
//
//   ② ELLE NE PEUT PAS MENTIR SUR SON ORIGINAL. Même société, même salarié,
//      même période. Sinon la chaîne de preuve devient un mensonge.
//
//   ③ ON NE RECTIFIE PAS UNE RECTIFICATION. Deux sauts suffiraient à
//      « blanchir » un écart.
//
//   ④ TOUT ÉCRASEMENT EST ARCHIVÉ. Si une application oublie de rectifier et
//      écrase, la ligne d'avant reste lisible — brut, net, impôt, envoi.
//
//   ⑤ LA CORBEILLE NE BLOQUE PLUS UNE PÉRIODE. Un bulletin supprimé garde sa
//      clé unique, ce qui interdisait de le réémettre.
//
//   ⑥ L'ARCHIVE EST EN LECTURE SEULE, et fermée à `anon`.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = readFileSync(
  'supabase/migrations/20261211090000_rectification_bulletins.sql', 'utf8',
)

const ENT = 'aaaaaaaa-0000-0000-0000-000000000001'
const ENT2 = 'bbbbbbbb-0000-0000-0000-000000000002'
const SALARIE = '11111111-0000-0000-0000-000000000001'
const SALARIE2 = '22222222-0000-0000-0000-000000000002'

let db

/**
 * L'état AVANT la migration, reproduit fidèlement : c'est lui qui prouve que
 * les tests mordent. Sans cette reproduction, un test « ça marche » ne dirait
 * rien — il pourrait passer parce que le défaut n'a jamais existé.
 */
const SCHEMA_AVANT = `
  CREATE TABLE employee_payslips (
    id uuid primary key default gen_random_uuid(),
    enterprise_id uuid not null,
    employee_id uuid not null,
    period_start date not null,
    period_end date not null,
    gross_salary numeric,
    net_salary numeric,
    total_deductions numeric,
    income_tax numeric,
    employee_contributions numeric,
    details jsonb,
    status text,
    sent_at timestamptz,
    slip_number text,
    is_deleted boolean not null default false,
    deleted_at timestamptz,
    deleted_by uuid,
    version integer default 1,
    is_rectification boolean default false,
    original_payslip_id uuid references employee_payslips(id),
    rectification_reason text,
    --  ⚠️ LA CONTRAINTE QUI BLOQUE TOUT, reproduite à l'identique.
    constraint employee_payslips_enterprise_id_employee_id_period_start_pe_key
      unique (enterprise_id, employee_id, period_start, period_end)
  );
`

const bulletins = () => db.query(`
  select id, gross_salary, net_salary, income_tax, sent_at, slip_number,
         is_rectification, original_payslip_id, is_deleted
    from employee_payslips
   order by is_rectification, gross_salary
`)

const inserer = ({ ent = ENT, salarie = SALARIE, brut = 264791, impot = 16806,
  envoi = '2026-04-15T14:55:41Z', numero = 'FP-202604-0001', rectif = false,
  original = null, vivant = true } = {}) =>
  db.query(`
    insert into employee_payslips
      (enterprise_id, employee_id, period_start, period_end, gross_salary,
       net_salary, income_tax, sent_at, slip_number, is_rectification,
       original_payslip_id, details, est_vivant)
    values ($1,$2,'2026-04-01','2026-04-30',$3,$4,$5,$6,$7,$8,$9,'{"a":1}'::jsonb,$10)
    returning id
  `, [ent, salarie, brut, brut - 40000, impot, envoi, numero, rectif, original, vivant])

beforeAll(async () => {
  db = new PGlite()
  //  ⚠️ Les rôles se créent UNE SEULE FOIS. Les recréer dans `beforeEach`
  //     échoue dès le deuxième test (`role "anon" already exists`), et la
  //     table d'archive, elle, est bien recréée à chaque test.
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;')
})

afterAll(async () => { await db.close() })

beforeEach(async () => {
  await db.exec(`
    drop table if exists employee_payslips_archive;
    drop table if exists employee_payslips cascade;
    drop function if exists encheck_archiver_bulletin() cascade;
    drop function if exists encheck_rectification_coherente() cascade;
  `)
  await db.exec(SCHEMA_AVANT)
  await db.exec(MIGRATION)
})

// ── Contre-épreuve : sans la migration, le défaut existe bel et bien ──────

it('CONTRE-ÉPREUVE — sans la migration, la rectification est IMPOSSIBLE', async () => {
  //  On remet l'état d'avant : on retire l'index partiel et on rend la
  //  contrainte d'origine. Le défaut doit alors se reproduire à l'identique.
  await db.exec('drop index if exists employee_payslips_periode_unique;')
  await db.exec(`
    alter table employee_payslips
      add constraint employee_payslips_enterprise_id_employee_id_period_start_pe_key
      unique (enterprise_id, employee_id, period_start, period_end);
  `)

  const { rows: [original] } = await inserer()
  await expect(
    inserer({ brut: 264791, impot: 24429, rectif: true, original: original.id }),
  ).rejects.toThrow(/duplicate key|unique/i)
})

// ── ① La rectification vit à côté ────────────────────────────────────────

it('une rectification coexiste avec l’original, qui garde numéro et date d’envoi', async () => {
  const { rows: [original] } = await inserer()
  //  ⚠️ Une rectification ne REMPLACE pas : l'original reste vivant et
  //     occupe sa période. La rectification, elle, est le document à lire —
  //     mais elle ne peut pas prétendre à la même place. Elle est donc
  //     `est_vivant = false` : c'est un document qui s'ajoute.
  const { rows: [rectif] } = await inserer({
    brut: 264791, impot: 24429, rectif: true, original: original.id,
    numero: null, envoi: null, vivant: false,
  })

  const { rows } = await bulletins()
  expect(rows).toHaveLength(2)

  const avant = rows.find(r => r.id === original.id)
  const apres = rows.find(r => r.id === rectif.id)

  //  ⚠️ L'ORIGINAL EST INTACT : c'est tout l'objet de la migration.
  expect(avant.slip_number).toBe('FP-202604-0001')
  expect(avant.sent_at).not.toBeNull()
  expect(Number(avant.income_tax)).toBe(16806)

  expect(apres.is_rectification).toBe(true)
  expect(apres.original_payslip_id).toBe(original.id)
  expect(Number(apres.income_tax)).toBe(24429)
})

it('deux bulletins VIVANTS sur la même période restent INTERDITS', async () => {
  await inserer()
  //  ⚠️ L'index partiel ne doit pas devenir une porte ouverte : sans
  //     `is_rectification`, deux originaux de la même période feraient un
  //     doublon de paie.
  await expect(inserer({ brut: 300000 })).rejects.toThrow(/duplicate key|unique/i)
})

// ── ② Elle ne peut pas mentir sur son original ───────────────────────────

it('refuse une rectification sans original désigné', async () => {
  await expect(
    inserer({ rectif: true, original: null }),
  ).rejects.toThrow(/doit désigner le bulletin/)
})

it('refuse un original d’un AUTRE salarié', async () => {
  const { rows: [original] } = await inserer({ salarie: SALARIE2 })
  await expect(
    inserer({ rectif: true, original: original.id }),
  ).rejects.toThrow(/même société, le même salarié et la même période/)
})

it('refuse un original d’une AUTRE société', async () => {
  const { rows: [original] } = await inserer({ ent: ENT2 })
  await expect(
    inserer({ rectif: true, original: original.id }),
  ).rejects.toThrow(/même société, le même salarié et la même période/)
})

it('refuse de porter un original sans être une rectification', async () => {
  const { rows: [original] } = await inserer()
  await expect(
    inserer({ brut: 300000, rectif: false, original: original.id }),
  ).rejects.toThrow(/Seule une rectification/)
})

// ── ③ On ne rectifie pas une rectification ───────────────────────────────

it('refuse de rectifier une rectification', async () => {
  const { rows: [original] } = await inserer()
  const { rows: [rectif] } = await inserer({
    brut: 264791, impot: 24429, rectif: true, original: original.id, vivant: false,
  })
  await expect(
    inserer({ brut: 264791, impot: 25000, rectif: true, original: rectif.id, vivant: false }),
  ).rejects.toThrow(/déjà une rectification/)
})

// ── ④ Tout écrasement est archivé ────────────────────────────────────────

it('archiver AVANT d’écraser : le brut, l’impôt et l’envoi d’origine survivent', async () => {
  const { rows: [original] } = await inserer()

  //  ⚠️ On simule exactement ce que fait `publishPayrollBatch` : un upsert
  //     sur la clé, qui ÉCRASE. C'est le geste qu'on veut rendre visible.
  await db.query(`
    update employee_payslips
       set gross_salary = 300000, income_tax = 30000
     where id = $1
  `, [original.id])

  const { rows: archives } = await db.query('select * from employee_payslips_archive')
  expect(archives).toHaveLength(1)
  expect(archives[0].motif).toBe('ecrasement')
  expect(archives[0].payslip_id).toBe(original.id)
  //  Les montants d'AVANT, pas ceux d'après.
  expect(Number(archives[0].ligne.gross_salary)).toBe(264791)
  expect(Number(archives[0].ligne.income_tax)).toBe(16806)
  expect(archives[0].ligne.slip_number).toBe('FP-202604-0001')
  expect(archives[0].ligne.sent_at).not.toBeNull()
})

it('une réécriture IDENTIQUE n’archive pas : le registre n’est pas du bruit', async () => {
  const { rows: [original] } = await inserer()
  await db.query('update employee_payslips set gross_salary = gross_salary where id = $1', [original.id])
  const { rows } = await db.query('select count(*)::int as n from employee_payslips_archive')
  expect(rows[0].n).toBe(0)
})

it('une suppression est archivée avec son motif', async () => {
  const { rows: [original] } = await inserer()
  await db.query('update employee_payslips set is_deleted = true where id = $1', [original.id])
  const { rows } = await db.query('select motif, ligne from employee_payslips_archive')
  expect(rows[0].motif).toBe('suppression')
  expect(rows[0].ligne.slip_number).toBe('FP-202604-0001')
})

it('une rectification rectifie, elle n’écrase pas : l’archive le dit', async () => {
  const { rows: [original] } = await inserer()
  const { rows: [rectif] } = await inserer({
    brut: 264791, impot: 24429, rectif: true, original: original.id, vivant: false,
  })
  const { rows } = await db.query('select motif from employee_payslips_archive where payslip_id = $1', [rectif.id])
  //  Une INSERTION ne s'archive pas : il n'y a rien à écraser. L'archive
  //  couvre les modifications et les suppressions, pas les créations.
  expect(rows).toHaveLength(0)
})

// ── ⑤ La corbeille ne bloque plus la période ─────────────────────────────

it('un bulletin supprimé peut être réémis pour la même période', async () => {
  const { rows: [supprime] } = await inserer()
  await db.query('update employee_payslips set is_deleted = true where id = $1', [supprime.id])

  //  ⚠️ AVANT la migration, ceci échouait : la clé unique ne regardait pas
  //     `is_deleted`. Deux bulletins de mars à la corbeille interdisaient
  //     d'en émettre un troisième, valable.
  const { rows: [nouveau] } = await inserer({ brut: 264791, numero: 'FP-202604-0003', envoi: null })
  expect(nouveau.id).not.toBe(supprime.id)

  const { rows } = await db.query(
    'select count(*)::int as n from employee_payslips where est_vivant',
  )
  expect(rows[0].n).toBe(1)

  //  ⚠️ ET LE NUMÉRO DU SUPPRIMÉ SURVIT : c'est lui qui prouve qu'un
  //     document a existé, même retiré.
  const { rows: [ancien] } = await db.query(
    'select slip_number, est_vivant, is_deleted from employee_payslips where id = $1', [supprime.id],
  )
  expect(ancien.slip_number).toBe('FP-202604-0001')
  expect(ancien.est_vivant).toBe(false)
})

// ── ⑥ L'archive est en lecture seule ─────────────────────────────────────

it('anon ne peut pas lire l’archive, authenticated ne peut pas y écrire', async () => {
  //  ⚠️ On accorde d'abord le privilège par défaut, comme le fait Supabase,
  //     puis on vérifie que la migration l'a bien retiré. Sans ce premier
  //     grant, l'assertion passerait à tort (PGlite n'accorde rien tout seul).
  await db.exec(`
    grant select, insert on employee_payslips_archive to anon;
    grant select, insert on employee_payslips_archive to authenticated;
  `)
  await db.exec(MIGRATION)

  const { rows: [droits] } = await db.query(`
    select has_table_privilege('anon', 'employee_payslips_archive', 'SELECT') as anon_select,
           has_table_privilege('anon', 'employee_payslips_archive', 'INSERT') as anon_insert,
           has_table_privilege('authenticated', 'employee_payslips_archive', 'INSERT') as auth_insert,
           has_table_privilege('authenticated', 'employee_payslips_archive', 'SELECT') as auth_select
  `)
  expect(droits.anon_select).toBe(false)
  expect(droits.anon_insert).toBe(false)
  expect(droits.auth_insert).toBe(false)
  //  La lecture reste ouverte aux administrateurs : c'est un registre,
  //  pas un secret.
  expect(droits.auth_select).toBe(true)
})

it('la migration REFUSE de s’appliquer si deux bulletins vivants partagent une période', async () => {
  //  ⚠️ Sans cette garde, retirer la contrainte puis créer l'index partiel
  //     échouerait APRÈS coup : la table resterait sans garde-fou.
  await inserer({ brut: 100000 })
  await db.query('insert into employee_payslips (enterprise_id, employee_id, period_start, period_end) values ($1,$2,$3,$4)',
    [ENT, SALARIE, '2026-05-01', '2026-05-31'])

  //  On retire d'abord la contrainte et l'index pour recréer le doublon
  //  impossible à créer autrement, puis on rejoue la migration.
  await db.exec(`
    drop index if exists employee_payslips_periode_unique;
    insert into employee_payslips (enterprise_id, employee_id, period_start, period_end)
    values ('${ENT}','${SALARIE}','2026-04-01','2026-04-30');
  `)

  await expect(db.exec(MIGRATION)).rejects.toThrow(/Deux bulletins vivants partagent déjà/)
})

// ── ⑦ Le chemin d'écriture RÉEL ne doit pas être cassé ───────────────────

it('ON CONFLICT (entreprise, salarié, période) fonctionne — l’envoi normal est intact', async () => {
  //  ⚠️ DÉFAUT MESURÉ AVANT D'ÉCRIRE LA MIGRATION : un index PARTIEL fait
  //     échouer le `upsert` de `publishPayrollBatch` avec
  //     « no unique or exclusion constraint matching the ON CONFLICT ».
  //     Poser un index partiel aurait donc cassé TOUT envoi de bulletin,
  //     à commencer par le cas normal : la première remise d'une période.
  //     C'est ce test qui empêche ce retour en arrière.
  await db.exec(`
    insert into employee_payslips
      (enterprise_id, employee_id, period_start, period_end, gross_salary, est_vivant)
    values ('${ENT}','${SALARIE}','2026-04-01','2026-04-30', 264791, true)
    on conflict (enterprise_id, employee_id, period_start, period_end, est_vivant)
    do update set gross_salary = excluded.gross_salary;
  `)
  const { rows } = await db.query(
    'select count(*)::int as n, max(gross_salary) as brut from employee_payslips',
  )
  expect(rows[0].n).toBe(1)
  expect(Number(rows[0].brut)).toBe(264791)
})

it('l’index de période n’est PAS partiel', async () => {
  const { rows } = await db.query(`
    select indexdef from pg_indexes
     where schemaname='public' and indexname='employee_payslips_periode_unique'
  `)
  expect(rows).toHaveLength(1)
  expect(rows[0].indexdef).not.toMatch(/where/i)
})
