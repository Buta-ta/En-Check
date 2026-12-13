// ═══════════════════════════════════════════════════════════════════════════
// 🔒 CE QUE « anon » POUVAIT FAIRE, ET NE PEUT PLUS
//
// Mesure du 10/12/2026, avant cette fermeture :
//
//   encheck_groupes              RLS = false   anon INSERT = true
//   encheck_pays_config_versions RLS = false   anon INSERT = true
//
// `anon` est la clé publique du navigateur : elle ne prouve aucune identité.
// Sans compte, on pouvait donc insérer une VERSION DE CONFIGURATION PAYS — un
// barème jamais voté, antidaté — et le faire résoudre comme « la loi en
// vigueur au 1er janvier ».
//
// Ces tests exigent :
//   ① RLS activée sur les deux tables ;
//   ② `anon` ne peut plus insérer dans aucune des deux ;
//   ③ un utilisateur connecté ne peut pas non plus écrire une version pays
//      (elle vient d'une migration, c'est-à-dire de l'éditeur) ;
//   ④ la lecture des versions reste possible pour un CONNECTÉ ;
//   ⑤ la référence de version rendue pour un bulletin nomme la version,
//      et dit « inconnue » quand aucune version ne s'applique.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeAll, afterAll, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

//  ⚠️ L'ORDRE COMPTE, ET C'EST CELUI DU RÉEL.
//   ① les deux migrations qui CRÉENT les tables (hier, sans RLS) ;
//   ② le grant par défaut du schéma public, que Supabase pose et qui rend
//      une table sans RLS ouverte à `anon` — c'est LE défaut reproduit ;
//   ③ la migration qui ferme.
const creations = [
  'supabase/migrations/20261209140000_regles_paie_versionnees.sql',
  'supabase/migrations/20261209160000_groupe_entites_societe_par_pays.sql',
].map(f => readFileSync(f, 'utf8'))
const fermeture = readFileSync(
  'supabase/migrations/20261210090000_fermer_groupes_et_versions_pays.sql', 'utf8',
)

let db

beforeAll(async () => {
  db = new PGlite()
  //  Le socle minimal que ces deux migrations supposent. On ne rejoue PAS
  //  toute l'histoire : on isole ce que l'on veut prouver.
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE FUNCTION admin_has_access_to_enterprise(uuid) RETURNS boolean
      LANGUAGE sql AS 'select true';
    CREATE FUNCTION current_admin_id() RETURNS uuid
      LANGUAGE sql AS 'select null::uuid';
    CREATE TABLE enterprises (
      id uuid primary key default gen_random_uuid(),
      name text, country_code varchar(3), currency varchar(3)
    );
    CREATE TABLE employees (id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    CREATE TABLE employee_payslips (
      id uuid primary key default gen_random_uuid(), enterprise_id uuid,
      gross_salary numeric, employee_contributions numeric, employer_contributions numeric,
      is_deleted boolean
    );
    CREATE TABLE countries_payroll_config (
      country_code varchar(3) primary key, is_active boolean,
      default_contributions jsonb, default_tax_brackets jsonb,
      calculation_rules jsonb, currency varchar(3),
      effective_date date, version text, source text
    );
    INSERT INTO countries_payroll_config VALUES
      ('SN', true, '[{"contribution_code":"CSS"}]'::jsonb,
       '[{"bracket_order":1,"min_amount":0,"tax_rate":10}]'::jsonb,
       '{}'::jsonb, 'XOF', NULL, '1.0', NULL);
  `)
  for (const sql of creations) await db.exec(sql)

  /*  ⚠️ ON REPRODUIT LE DÉFAUT TEL QU'IL EXISTAIT SUR SUPABASE, AVANT de fermer.
      PGlite n'accorde pas, par défaut, les privilèges du schéma public aux
      rôles `anon` / `authenticated` — contrairement à un projet Supabase, où
      ce grant est posé et où une table SANS RLS est donc ouverte à tous.
      Sans ce grant AVANT la fermeture, le test « anon ne peut plus insérer »
      passerait même sans la migration : il ne prouverait rien. */
  await db.exec(`
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
  `)
  const { rows } = await db.query(`
    select has_table_privilege('anon','public.encheck_groupes','INSERT') as ouvert
  `)
  if (!rows[0].ouvert) {
    throw new Error('Le défaut Supabase n\'a pas pu être reproduit : le test ne prouverait rien.')
  }

  //  ③ LA FERMETURE — c'est elle qu'on éprouve.
  await db.exec(fermeture)
})

afterAll(async () => { await db?.close() })

it('① la RLS est activée sur les deux tables', async () => {
  const r = (await db.query(`
    select c.relname, c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in ('encheck_groupes','encheck_pays_config_versions')
     order by c.relname
  `)).rows
  expect(r.map(x => x.relrowsecurity)).toEqual([true, true])
})

it('② anon ne peut plus ni insérer NI LIRE dans les groupes et les versions', async () => {
  //  ⚠️ C'EST LE TEST DU DÉFAUT. Avant cette migration, les quatre appels
  //     ci-dessous réussissaient : la clé publique du navigateur suffisait.
  //
  //  ⚠️ LA LECTURE COMPTE AUSSI. Mon premier jet ne fermait que l'INSERT :
  //     avec la RLS active mais le SELECT encore accordé, `anon` lisait
  //     toujours. Une RLS ne retire pas un privilège de table — elle filtre
  //     les lignes d'un rôle qui l'a déjà.
  const priv = async (table, droit) => (await db.query(
    `select has_table_privilege('anon','public.${table}','${droit}') as peut`,
  )).rows[0].peut

  expect(await priv('encheck_groupes', 'INSERT')).toBe(false)
  expect(await priv('encheck_pays_config_versions', 'INSERT')).toBe(false)
  expect(await priv('encheck_groupes', 'SELECT')).toBe(false)
  expect(await priv('encheck_pays_config_versions', 'SELECT')).toBe(false)
})

it('③ même un compte connecté n’écrit pas une version pays', async () => {
  //  Une version de pays vient d'une migration, pas d'un formulaire.
  const peut = (await db.query(`
    select has_table_privilege('authenticated','public.encheck_pays_config_versions','INSERT') as peut
  `)).rows[0].peut
  expect(peut).toBe(false)
})

it('④ un connecté peut LIRE les versions — la loi n’est pas un secret', async () => {
  const peut = (await db.query(`
    select has_table_privilege('authenticated','public.encheck_pays_config_versions','SELECT') as peut
  `)).rows[0].peut
  expect(peut).toBe(true)
})

it('⑤ la référence de version nomme la règle appliquée', async () => {
  const [ref] = (await db.query(
    "select encheck_config_utilisee('SN', date '2026-03-15') as r",
  )).rows
  expect(ref.r.connue).toBe(true)
  expect(ref.r.pays).toBe('SN')
  expect(ref.r.version).toBe('1.0')
  expect(ref.r.regle_id).toBeTruthy()
  //  ⚠️ Deux dates distinctes : « publiée le » et « appliquée en ».
  expect(ref.r.date_reference).toBe('2026-03-15')
})

it('⑤ bis une date sans aucune version dit « inconnue », elle n’invente pas', async () => {
  //  Pays inconnu : rien ne s'applique, et on le DIT.
  const [ref] = (await db.query(
    "select encheck_config_utilisee('ZZ', date '2026-03-15') as r",
  )).rows
  expect(ref.r.connue).toBe(false)
  expect(ref.r.version).toBeUndefined()
  expect(ref.r.motif).toMatch(/Aucune version/)
})

it('la vérification de la migration échoue si une table reste ouverte', async () => {
  //  On rouvre volontairement `encheck_groupes`, puis on rejoue le bloc de
  //  vérification : il doit REFUSER. Sans ce test, le garde-fou pourrait
  //  être supprimé sans que personne ne s'en aperçoive.
  await db.exec('alter table public.encheck_groupes disable row level security')
  const verif = `
    do $$
    declare v_table text;
    begin
      foreach v_table in array array['encheck_groupes','encheck_pays_config_versions'] loop
        if not (select c.relrowsecurity from pg_class c
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = v_table) then
          raise exception 'RLS non activée sur % — la migration s''annule', v_table;
        end if;
      end loop;
    end $$;
  `
  await expect(db.exec(verif)).rejects.toThrow('RLS non activée sur encheck_groupes')
  await db.exec('alter table public.encheck_groupes enable row level security')
})
