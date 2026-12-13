// ═══════════════════════════════════════════════════════════════════════════
// 🏷️ LE MODÈLE IMPORTÉ DOIT DIRE « PAYS »
//
// Le défaut, mesuré le 9/12/2026 en base : le défaut de colonne `origine` est
// passé à 'personnalisee' (migration 20261209120000), mais AUCUNE fonction
// d'import n'écrit `origine`. Contre-épreuve en transaction annulée :
//
//   charger le modèle du Sénégal → css_employee, css_employer, ipm, cfce
//   sortent tous en 'personnalisee'
//
// Conséquence : encheck_remplacer_par_modele_pays ne supprime que
// `origine = 'pays'`, donc ne supprime RIEN. Les cotisations de l'ancien pays
// restent au changement de pays. C'est le défaut « crtv/fne » du Cameroun,
// revenu par l'autre bout.
//
// Ces tests exigent :
//   ① un import sans origine écrite → 'pays' pour ce qui existe au modèle ;
//   ② un import d'une règle maison → 'personnalisee', jamais 'pays' ;
//   ③ une origine fournie par l'appelant est respectée (surcharge comprise) ;
//   ④ la réparation ne touche QUE la copie exacte ;
//   ⑤ la réparation refuse un appelant qui n'administre pas l'entreprise.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261209180000_origine_import_modele_pays.sql', import.meta.url),
  'utf8',
)

let db
const ENT = '00000000-0000-0000-0000-000000000001'

//  Le modèle du pays, tel que la base le stocke : deux cotisations dont une
//  obligatoire, un barème de deux tranches.
const MODELE_PAYS = {
  default_contributions: [
    {
      contribution_type: 'social', contribution_code: 'CSS', contribution_name: 'Caisse de sécurité sociale',
      paid_by: 'both', calculation_method: 'percentage', rate_employee: 3.6, rate_employer: 8.4,
      fixed_amount: 0, calculation_base: 'gross_salary', is_mandatory: true,
    },
    {
      contribution_type: 'social', contribution_code: 'IPM', contribution_name: 'Impôt sur les prestations médicales',
      paid_by: 'both', calculation_method: 'percentage', rate_employee: 3, rate_employer: 3,
      fixed_amount: 0, calculation_base: 'gross_salary', is_mandatory: true,
    },
  ],
  default_tax_brackets: [
    { bracket_name: 'Jusqu’à 50 000', min_amount: 0, max_amount: 50000, tax_rate: 0, bracket_order: 1 },
    { bracket_name: 'Au-delà', min_amount: 50000, max_amount: null, tax_rate: 20, bracket_order: 2 },
  ],
}

const importe = (lignes) => db.query(
  'select paie_remplacer_configuration($1,$2,$3,$4,$5,$6,$7)',
  [ENT, JSON.stringify(lignes), '[]', '{}', null, null, null],
)
const importeTranches = (tranches) => db.query(
  'select paie_remplacer_configuration($1,$2,$3,$4,$5,$6,$7)',
  [ENT, '[]', JSON.stringify(tranches), '{}', null, null, null],
)
const origines = async () => (await db.query(
  'select contribution_code, origine from enterprise_payroll_contributions order by contribution_code',
)).rows

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE TABLE enterprises(id uuid primary key, country_code text, currency text, fiscal_country_label text);
    CREATE TABLE countries_payroll_config(
      country_code text primary key, is_active boolean,
      default_contributions jsonb, default_tax_brackets jsonb
    );
    CREATE TABLE payroll_settings(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid unique,
      custom_tax_rules jsonb, created_at timestamptz, updated_at timestamptz
    );
    CREATE TABLE enterprise_payroll_contributions(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid,
      contribution_type text, contribution_code text, contribution_name text, paid_by text,
      calculation_method text, rate_employee numeric, rate_employer numeric, fixed_amount numeric,
      calculation_base text, min_base numeric, max_base numeric, is_mandatory boolean,
      is_active boolean, display_order integer, notes text,
      origine text not null default 'personnalisee', valeur_pays jsonb
    );
    CREATE TABLE enterprise_tax_brackets(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid,
      bracket_name text, min_amount numeric, max_amount numeric, tax_rate numeric,
      fixed_deduction numeric, tax_type text, bracket_order integer, is_active boolean,
      origine text not null default 'personnalisee', valeur_pays jsonb
    );
    CREATE FUNCTION admin_has_access_to_enterprise(uuid) RETURNS boolean LANGUAGE sql
      AS 'select coalesce(current_setting(''audit.allowed'', true), ''yes'') <> ''no''';
    --  Le trigger de vérité de l'origine, tel qu'il existe en base depuis le 133.
    CREATE FUNCTION encheck_origine_verifiee() RETURNS trigger LANGUAGE plpgsql AS $t$
    DECLARE v_pays text; v_code text;
    BEGIN
      IF TG_OP = 'UPDATE' AND NEW.origine IS NOT DISTINCT FROM OLD.origine THEN RETURN NEW; END IF;
      IF coalesce(NEW.origine, 'personnalisee') <> 'pays' THEN RETURN NEW; END IF;
      SELECT e.country_code INTO v_pays FROM enterprises e WHERE e.id = NEW.enterprise_id;
      IF v_pays IS NULL THEN RAISE EXCEPTION 'Entreprise inconnue'; END IF;
      IF TG_TABLE_NAME = 'enterprise_payroll_contributions' THEN
        v_code := NEW.contribution_code;
        IF NOT EXISTS (
          SELECT 1 FROM countries_payroll_config c,
                        jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) x
           WHERE c.country_code = v_pays AND coalesce(x->>'contribution_code', x->>'code') = v_code
        ) THEN
          RAISE EXCEPTION 'La cotisation « % » n''existe pas dans le modèle du pays %', v_code, v_pays;
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM countries_payroll_config c
           WHERE c.country_code = v_pays
             AND jsonb_array_length(coalesce(c.default_tax_brackets, '[]'::jsonb)) > 0
        ) THEN RAISE EXCEPTION 'Le pays % n''a aucun barème', v_pays; END IF;
      END IF;
      RETURN NEW;
    END $t$;
    CREATE TRIGGER trg_origine_contributions BEFORE INSERT OR UPDATE OF origine
      ON enterprise_payroll_contributions FOR EACH ROW EXECUTE FUNCTION encheck_origine_verifiee();
    CREATE TRIGGER trg_origine_tranches BEFORE INSERT OR UPDATE OF origine
      ON enterprise_tax_brackets FOR EACH ROW EXECUTE FUNCTION encheck_origine_verifiee();
    INSERT INTO enterprises VALUES ('${ENT}', 'SN', 'XOF', 'Sénégal');
  `)
  await db.query(
    'insert into countries_payroll_config(country_code, is_active, default_contributions, default_tax_brackets) values ($1, true, $2, $3)',
    ['SN', JSON.stringify(MODELE_PAYS.default_contributions), JSON.stringify(MODELE_PAYS.default_tax_brackets)],
  )
  await db.exec(migration)
}, 30000)

afterAll(async () => { await db?.close() })

beforeEach(async () => {
  await db.exec(`
    delete from enterprise_payroll_contributions;
    delete from enterprise_tax_brackets;
    delete from payroll_settings;
    alter table enterprises alter column country_code set default null;
  `)
  await db.exec("update enterprises set country_code = 'SN'")
  await db.exec("select set_config('audit.allowed', 'yes', false)")
})

it('un import sans origine écrite marque « pays » ce qui vient du modèle', async () => {
  await importe(MODELE_PAYS.default_contributions)
  //  ⚠️ C'EST LE TEST DU DÉFAUT MESURÉ. Avant cette migration : 'personnalisee'
  //     partout, donc jamais nettoyé au changement de pays.
  expect(await origines()).toEqual([
    { contribution_code: 'CSS', origine: 'pays' },
    { contribution_code: 'IPM', origine: 'pays' },
  ])
})

it('une règle qui n’existe pas au modèle reste « personnalisee »', async () => {
  await importe([
    ...MODELE_PAYS.default_contributions,
    { contribution_code: 'MUTUELLE_MAISON', contribution_name: 'Mutuelle maison', paid_by: 'both', rate_employee: 1 },
  ])
  const parCode = Object.fromEntries((await origines()).map(l => [l.contribution_code, l.origine]))
  expect(parCode.MUTUELLE_MAISON).toBe('personnalisee')
  expect(parCode.CSS).toBe('pays')
})

it('une origine fournie par l’appelant est respectée, surcharge comprise', async () => {
  await importe([
    { ...MODELE_PAYS.default_contributions[0], origine: 'surcharge', valeur_pays: { rate_employee: 3.6 } },
  ])
  const [ligne] = await origines()
  expect(ligne.origine).toBe('surcharge')
  const vp = (await db.query('select valeur_pays from enterprise_payroll_contributions')).rows[0].valeur_pays
  expect(vp).toEqual({ rate_employee: 3.6 })
})

it('un import de tranches marque « pays » quand le pays a un barème', async () => {
  await importeTranches(MODELE_PAYS.default_tax_brackets)
  const r = (await db.query(
    'select count(*)::int as n from enterprise_tax_brackets where origine = $1', ['pays'],
  )).rows[0]
  expect(r.n).toBe(2)
})

it('sans barème au pays, une tranche importée est « personnalisee »', async () => {
  await db.query("update countries_payroll_config set default_tax_brackets = '[]'::jsonb where country_code = 'SN'")
  await importeTranches([{ bracket_name: 'Maison', min_amount: 0, tax_rate: 5, bracket_order: 1 }])
  const [t] = (await db.query('select origine from enterprise_tax_brackets')).rows
  expect(t.origine).toBe('personnalisee')
  await db.query(
    'update countries_payroll_config set default_tax_brackets = $1 where country_code = $2',
    [JSON.stringify(MODELE_PAYS.default_tax_brackets), 'SN'],
  )
})

// ── La réparation ──────────────────────────────────────────────────────

it('la réparation remet « pays » sur une copie EXACTE du modèle', async () => {
  //  On fabrique l'état fautif : une copie du pays marquée personnalisée.
  await db.query(`
    insert into enterprise_payroll_contributions
      (enterprise_id, contribution_type, contribution_code, contribution_name, paid_by,
       calculation_method, rate_employee, rate_employer, fixed_amount, calculation_base, is_mandatory, origine)
    values ($1,'social','CSS','Caisse de sécurité sociale','both','percentage',3.6,8.4,0,'gross_salary',true,'personnalisee')
  `, [ENT])

  const r = (await db.query('select * from encheck_repare_origine_imports($1)', [ENT])).rows[0]
  expect(Number(r.cotisations_reparees)).toBe(1)
  expect((await origines())[0].origine).toBe('pays')
})

it('la réparation NE TOUCHE PAS une ligne que l’entreprise a modifiée', async () => {
  //  Même code, mais le taux a changé : c'est une décision, pas une copie.
  await db.query(`
    insert into enterprise_payroll_contributions
      (enterprise_id, contribution_type, contribution_code, contribution_name, paid_by,
       calculation_method, rate_employee, rate_employer, fixed_amount, calculation_base, is_mandatory, origine)
    values ($1,'social','CSS','Caisse de sécurité sociale','both','percentage',5,8.4,0,'gross_salary',true,'personnalisee')
  `, [ENT])

  const r = (await db.query('select * from encheck_repare_origine_imports($1)', [ENT])).rows[0]
  expect(Number(r.cotisations_reparees)).toBe(0)
  expect((await origines())[0].origine).toBe('personnalisee')
})

it('la réparation ne touche pas une tranche dont une borne diffère', async () => {
  await db.query(`
    insert into enterprise_tax_brackets
      (enterprise_id, bracket_name, min_amount, max_amount, tax_rate, fixed_deduction, tax_type, bracket_order, is_active, origine)
    values ($1,'Jusqu’à 50 000',0,50000,0,0,'irpp',1,true,'personnalisee')
  `, [ENT])
  //  La tranche 2 n'est pas insérée : seule la 1 correspond exactement.
  const r = (await db.query('select * from encheck_repare_origine_imports($1)', [ENT])).rows[0]
  expect(Number(r.tranches_reparees)).toBe(1)
})

it('la réparation refuse un appelant sans accès administratif', async () => {
  await db.exec("select set_config('audit.allowed', 'no', false)")
  await expect(db.query('select * from encheck_repare_origine_imports($1)', [ENT]))
    .rejects.toThrow('Accès administratif refusé')
})

it('la réparation est idempotente', async () => {
  await db.query(`
    insert into enterprise_payroll_contributions
      (enterprise_id, contribution_type, contribution_code, contribution_name, paid_by,
       calculation_method, rate_employee, rate_employer, fixed_amount, calculation_base, is_mandatory, origine)
    values ($1,'social','CSS','Caisse de sécurité sociale','both','percentage',3.6,8.4,0,'gross_salary',true,'personnalisee')
  `, [ENT])
  await db.query('select * from encheck_repare_origine_imports($1)', [ENT])
  const second = (await db.query('select * from encheck_repare_origine_imports($1)', [ENT])).rows[0]
  expect(Number(second.cotisations_reparees)).toBe(0)
  expect((await origines())[0].origine).toBe('pays')
})
