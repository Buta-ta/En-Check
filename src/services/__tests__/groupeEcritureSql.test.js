// ═══════════════════════════════════════════════════════════════════════════
// 🏢 ÉCRIRE UN GROUPE SANS S'OUVRIR LA LECTURE DES SALAIRES DES AUTRES
//
// La synthèse de groupe (`encheck_groupe_synthese`) REFUSE si l'appelant
// n'administre pas TOUTES les sociétés — c'est la règle du 9/12, et elle est
// juste : une synthèse partielle aurait l'air complète.
//
// Mais cette règle crée un piège que la migration d'écriture devait fermer :
// si l'on peut RATTACHER à son groupe une société qu'on n'administre pas,
// alors on se donne l'accès à ses salaires par la bande. L'escalade serait
// silencieuse, et elle passerait par un bouton anodin.
//
// Ces tests exigent :
//   ① rattacher une société qu'on n'administre pas est REFUSÉ, avec son nom ;
//   ② rattacher une société déjà dans un autre groupe est REFUSÉ ;
//   ③ la devise : on prévient au geste, on ne découvre pas à la lecture ;
//   ④ un nom vide ou une devise mal formée sont refusés en français ;
//   ⑤ `administre_tout` dit la vérité AVANT le clic sur la synthèse ;
//   ⑥ `anon` ne peut exécuter aucune des trois fonctions.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migrations = [
  'supabase/migrations/20261209140000_regles_paie_versionnees.sql',
  'supabase/migrations/20261209160000_groupe_entites_societe_par_pays.sql',
  'supabase/migrations/20261210090000_fermer_groupes_et_versions_pays.sql',
  'supabase/migrations/20261210095000_groupe_ecriture.sql',
].map(f => readFileSync(f, 'utf8'))

let db

//  L'administrateur courant change au fil des tests : c'est lui qui décide
//  de l'accès. On le simule par un réglage de session, comme `audit.allowed`
//  le fait déjà dans les tests existants.
const ADMIN = '11111111-1111-1111-1111-111111111111'
const AUTRE = '22222222-2222-2222-2222-222222222222'

const ENT_A = 'aaaaaaaa-0000-0000-0000-000000000001'
const ENT_B = 'bbbbbbbb-0000-0000-0000-000000000002'
const ENT_C = 'cccccccc-0000-0000-0000-000000000003'

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE TABLE employees (id uuid primary key default gen_random_uuid(), enterprise_id uuid);
    CREATE TABLE employee_payslips (
      id uuid primary key default gen_random_uuid(), enterprise_id uuid,
      gross_salary numeric, employee_contributions numeric, employer_contributions numeric,
      is_deleted boolean
    );
    CREATE TABLE countries_payroll_config (
      country_code varchar(3) primary key, is_active boolean,
      default_contributions jsonb, default_tax_brackets jsonb,
      calculation_rules jsonb, currency varchar(3), effective_date date,
      version text, source text
    );
    CREATE TABLE enterprises (
      id uuid primary key default gen_random_uuid(),
      name text, country_code varchar(3), currency varchar(3)
    );
    --  Les helpers d'identite sont simules : current_admin_id lit un reglage
    --  de session, et l'acces a une societe depend de la table droits que
    --  chaque test garnit. Meme principe que les tests SQL existants.
    CREATE TABLE droits (admin_id uuid, enterprise_id uuid);
    CREATE FUNCTION current_admin_id() RETURNS uuid LANGUAGE sql STABLE
      AS $$ select nullif(current_setting('test.admin', true), '')::uuid $$;
    CREATE FUNCTION admin_has_access_to_enterprise(p_entreprise uuid) RETURNS boolean
      LANGUAGE sql STABLE
      AS $$ select exists (
        select 1 from droits d
         where d.enterprise_id = p_entreprise
           and d.admin_id = current_admin_id()
      ) $$;
    INSERT INTO enterprises (id, name, country_code, currency) VALUES
      ('${ENT_A}', 'Alpha SARL', 'BJ', 'XOF'),
      ('${ENT_B}', 'Beta SA', 'SN', 'XOF'),
      ('${ENT_C}', 'Gamma Ltd', 'NG', 'NGN');
    INSERT INTO droits VALUES ('${ADMIN}', '${ENT_A}'), ('${ADMIN}', '${ENT_B}');
  `)
  for (const sql of migrations) await db.exec(sql)
}, 40000)

afterAll(async () => { await db?.close() })

beforeEach(async () => {
  await db.exec(`
    delete from enterprises where id not in ('${ENT_A}','${ENT_B}','${ENT_C}');
    update enterprises set groupe_id = null;
    delete from encheck_groupes;
    delete from droits;
    insert into droits values ('${ADMIN}', '${ENT_A}'), ('${ADMIN}', '${ENT_B}');
  `)
  await db.query("select set_config('test.admin', $1, false)", [ADMIN])
})

const enTantQue = (id) => db.query("select set_config('test.admin', $1, false)", [id])

it('créer un groupe rend un identifiant, et le groupe est vide', async () => {
  const { rows } = await db.query("select encheck_groupe_creer('Groupe Mayele', 'XOF', 'BJ') as id")
  const id = rows[0].id
  expect(id).toBeTruthy()
  const g = (await db.query('select nom, devise_consolidation, cree_par from encheck_groupes where id=$1', [id])).rows[0]
  expect(g.nom).toBe('Groupe Mayele')
  expect(g.cree_par).toBe(ADMIN)
  //  ⚠️ Créer un groupe ne rattache RIEN : le rattachement change qui peut
  //     lire les salaires, c'est donc un second geste explicite.
  const n = (await db.query('select count(*)::int as n from enterprises where groupe_id=$1', [id])).rows[0].n
  expect(n).toBe(0)
})

it('① rattacher une société qu’on n’administre PAS est refusé, avec son nom', async () => {
  const id = (await db.query("select encheck_groupe_creer('G') as id")).rows[0].id
  //  ⚠️ C'EST LE CŒUR DU SUJET. Gamma appartient à quelqu'un d'autre. La
  //     rattacher ouvrirait la lecture de ses salaires par la synthèse.
  await expect(db.query('select encheck_groupe_rattacher($1,$2,true)', [id, ENT_C]))
    .rejects.toThrow(/Gamma Ltd/)
  const g = (await db.query('select groupe_id from enterprises where id=$1', [ENT_C])).rows[0]
  expect(g.groupe_id).toBeNull()
})

it('rattacher une société qu’on administre fonctionne', async () => {
  const id = (await db.query("select encheck_groupe_creer('G') as id")).rows[0].id
  const msg = (await db.query('select encheck_groupe_rattacher($1,$2,true) as m', [id, ENT_A])).rows[0].m
  expect(msg).toMatch(/Alpha SARL/)
  const g = (await db.query('select groupe_id from enterprises where id=$1', [ENT_A])).rows[0]
  expect(g.groupe_id).toBe(id)
})

it('② rattacher une société déjà dans un AUTRE groupe est refusé', async () => {
  const g1 = (await db.query("select encheck_groupe_creer('G1') as id")).rows[0].id
  const g2 = (await db.query("select encheck_groupe_creer('G2') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g1, ENT_A])
  await expect(db.query('select encheck_groupe_rattacher($1,$2,true)', [g2, ENT_A]))
    .rejects.toThrow(/détachez/)
  //  ⚠️ Le lien d'origine est INTACT : on refuse, on ne déplace pas.
  const g = (await db.query('select groupe_id from enterprises where id=$1', [ENT_A])).rows[0]
  expect(g.groupe_id).toBe(g1)
})

it('détacher est toujours permis à qui administre la société', async () => {
  const g = (await db.query("select encheck_groupe_creer('G') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_A])
  await db.query('select encheck_groupe_rattacher($1,$2,false)', [g, ENT_A])
  const r = (await db.query('select groupe_id from enterprises where id=$1', [ENT_A])).rows[0]
  expect(r.groupe_id).toBeNull()
})

it('③ une devise différente est refusée AU GESTE, pas découverte à la lecture', async () => {
  //  Gamma est en NGN, le groupe consolide en XOF. La synthèse ne les
  //  additionnerait pas (règle du 9/12 : pas d'invention de taux). On le dit
  //  maintenant, et on donne la sortie : changer la devise du groupe.
  const g = (await db.query("select encheck_groupe_creer('G','XOF') as id")).rows[0].id
  //  On donne d'abord l'accès à Gamma, pour isoler le motif DEVISE.
  await db.exec(`insert into droits values ('${ADMIN}', '${ENT_C}')`)
  await expect(db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_C]))
    .rejects.toThrow(/NGN/)
})

it('④ un nom vide est refusé en français', async () => {
  await expect(db.query("select encheck_groupe_creer('   ')")).rejects.toThrow(/nom du groupe/)
})

it('④ bis une devise mal formée est refusée, avec un exemple', async () => {
  await expect(db.query("select encheck_groupe_creer('G','xof')")).rejects.toThrow(/trois lettres/)
})

it('⑤ administre_tout dit la vérité AVANT le clic sur la synthèse', async () => {
  const g = (await db.query("select encheck_groupe_creer('G') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_A])
  //  Alpha (administrée) + Gamma (ajoutée en base, pas administrée)
  await db.exec(`update enterprises set groupe_id = '${g}' where id = '${ENT_C}'`)
  const ligne = (await db.query('select * from encheck_groupes_accessibles()')).rows
    .find(x => x.groupe_id === g)
  expect(ligne.societes).toBe(2)
  //  ⚠️ L'écran doit pouvoir dire « la synthèse refusera » SANS essayer.
  expect(ligne.administre_tout).toBe(false)
})

it('⑤ bis administre_tout vaut true quand toutes les sociétés sont administrées', async () => {
  const g = (await db.query("select encheck_groupe_creer('G','XOF') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_A])
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_B])
  const ligne = (await db.query('select * from encheck_groupes_accessibles()')).rows
    .find(x => x.groupe_id === g)
  expect(ligne.societes).toBe(2)
  expect(ligne.administre_tout).toBe(true)
  expect(ligne.devise_unique).toBe('XOF')
})

it('la devise_unique rend NULL quand les sociétés n’ont pas la même devise', async () => {
  const g = (await db.query("select encheck_groupe_creer('G') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_A])
  await db.exec(`update enterprises set groupe_id = '${g}' where id = '${ENT_C}'`)
  const ligne = (await db.query('select * from encheck_groupes_accessibles()')).rows
    .find(x => x.groupe_id === g)
  //  ⚠️ NULL, et non un total faux : on ne consolide pas en un chiffre unique.
  expect(ligne.devise_unique).toBeNull()
})

it('un administrateur sans lien ne voit pas les groupes des autres', async () => {
  const g = (await db.query("select encheck_groupe_creer('Secret') as id")).rows[0].id
  await db.query('select encheck_groupe_rattacher($1,$2,true)', [g, ENT_A])
  await enTantQue(AUTRE)
  const lignes = (await db.query('select * from encheck_groupes_accessibles()')).rows
  expect(lignes.find(x => x.groupe_id === g)).toBeUndefined()
})

it('⑥ anon ne peut exécuter aucune des trois fonctions', async () => {
  const r = (await db.query(`
    select has_function_privilege('anon','public.encheck_groupe_creer(text, varchar, varchar)','EXECUTE') as a,
           has_function_privilege('anon','public.encheck_groupe_rattacher(uuid, uuid, boolean)','EXECUTE') as b,
           has_function_privilege('anon','public.encheck_groupes_accessibles()','EXECUTE') as c
  `)).rows[0]
  expect([r.a, r.b, r.c]).toEqual([false, false, false])
})
