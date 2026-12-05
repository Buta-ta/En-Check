// src/services/__tests__/overtimeSettingsCreation.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧱 `overtime_settings` PEUT ENFIN ÊTRE CRÉÉE DEPUIS LE DÉPÔT (faille n°7)
//
// LE PROBLÈME, MESURÉ
// ────────────────────────────────────────────────────────────────────────────
//   grep -rni "create table.*overtime_settings" supabase/migrations/  →  0
//
//   La table existe en production et aucune migration ne la crée. Le code qui
//   l'écrit (`featureService.js:540`) échoue alors EN SILENCE (`return false`)
//   et l'écran affiche une erreur générique.
//
// CE QUE CE FICHIER PROUVE
// ────────────────────────────────────────────────────────────────────────────
//   1. dans un environnement NEUF (aucune table), la migration crée la table ;
//   2. les 19 colonnes et leurs types sont EXACTEMENT ceux de la production —
//      relevés au catalogue, pas déduits du code ;
//   3. le comportement d'écriture de l'application, transposé en SQL, fonctionne :
//      recherche par `enterprise_id`, puis insertion ;
//   4. l'unicité « une ligne par entreprise » tient — sinon le calcul de paie
//      deviendrait indéterminé ;
//   5. la table naît FERMÉE : `anon` ne lit pas, aucune politique publique ;
//   6. la migration est rejouable et ne détruit rien sur une base existante ;
//   7. les contre-épreuves mordent : retirer la fermeture, ou changer un
//      défaut de paie, et la vérification refuse de valider.
//
// ⚠️ Valeurs FICTIVES. Aucune ne vient de la production.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION =
  'supabase/migrations/20261205000010_overtime_settings_creation.sql'

const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'
const ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

let db
let migrationSql

/**
 * Les 19 colonnes relevées en production, avec leur type exact.
 * ⚠️ C'est la table de vérité de ce fichier : si la migration dérive, ce
 * tableau le montre colonne par colonne.
 */
const COLONNES_PRODUCTION = [
  ['id', 'uuid', true],
  ['enterprise_id', 'uuid', true],
  ['calculation_mode', 'character varying(20)', true],
  ['daily_threshold', 'numeric(4,2)', true],
  ['daily_threshold_major', 'numeric(4,2)', false],
  ['weekly_threshold', 'numeric(5,2)', true],
  ['weekly_threshold_major', 'numeric(5,2)', false],
  ['rate_normal', 'numeric(5,2)', true],
  ['rate_major', 'numeric(5,2)', true],
  ['rate_sunday', 'numeric(5,2)', false],
  ['rate_holiday', 'numeric(5,2)', false],
  ['include_weekends', 'boolean', false],
  ['auto_calculate', 'boolean', false],
  ['require_approval', 'boolean', false],
  ['created_at', 'timestamp with time zone', false],
  ['updated_at', 'timestamp with time zone', false],
  ['created_by', 'uuid', false],
  ['overtime_major_after_hours', 'numeric(4,2)', false],
  ['alerte_hebdo_activee', 'boolean', true],
]

async function schemaColonnes() {
  const { rows } = await db.query(
    `select a.attname as nom,
            format_type(a.atttypid, a.atttypmod) as type,
            a.attnotnull as non_nul
       from pg_attribute a
      where a.attrelid = 'public.overtime_settings'::regclass
        and a.attnum > 0
        and not a.attisdropped
      order by a.attnum`,
  )
  return rows.map((r) => [r.nom, r.type, r.non_nul])
}

beforeAll(async () => {
  db = new PGlite()

  //  ⚠️ ENVIRONNEMENT NEUF : aucune table produit. C'est le cas d'usage
  //  qu'on répare — le staging qui n'a jamais eu `overtime_settings`.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;

    create table public.admins (id uuid primary key, user_id uuid, role text, is_active boolean);
    create table public.admin_entreprises (admin_id uuid, enterprise_id uuid, is_active boolean);

    create function public.current_admin_id() returns uuid language sql stable as
      $$ select nullif(current_setting('test.admin_id', true), '')::uuid $$;

    create function public.admin_has_access_to_enterprise(target_enterprise_id uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
      select exists(
        select 1 from public.admins a
         where a.id = public.current_admin_id()
           and (a.role = 'super_admin'
                or exists (select 1 from public.admin_entreprises ae
                            where ae.admin_id = a.id
                              and ae.enterprise_id = target_enterprise_id
                              and ae.is_active is true)))
    $$;

    insert into public.admins values ('${ADMIN_A}', '${ADMIN_A}', 'admin', true);
    insert into public.admin_entreprises values ('${ADMIN_A}', '${ENT_A}', true);
  `)

  migrationSql = readFileSync(MIGRATION, 'utf8')
})

afterAll(async () => {
  await db?.close()
})

async function endosser(role) {
  await db.exec('reset role')
  if (role) await db.exec(`set role ${role}`)
}

async function enTantQueAdmin(adminId = ADMIN_A) {
  await db.exec('reset role')
  await db.query("select set_config('test.admin_id', $1, false)", [adminId])
  await db.exec('set role authenticated')
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. ENVIRONNEMENT NEUF — la table manque, puis elle existe
// ═══════════════════════════════════════════════════════════════════════════
describe('environnement neuf — le problème est bien reproduit', () => {
  it('avant la migration, la table n’existe pas', async () => {
    const { rows } = await db.query(
      "select to_regclass('public.overtime_settings') as t",
    )
    expect(rows[0].t).toBe(null)
  })
})

describe('la migration crée la table', () => {
  it('elle s’applique sans erreur sur une base vide', async () => {
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('les 19 colonnes ont EXACTEMENT les types de la production', async () => {
    expect(await schemaColonnes()).toEqual(COLONNES_PRODUCTION)
  })

  it('les 8 colonnes NOT NULL sont celles de la production', async () => {
    const { rows } = await db.query(
      `select a.attname from pg_attribute a
        where a.attrelid = 'public.overtime_settings'::regclass
          and a.attnum > 0 and not a.attisdropped and a.attnotnull
        order by a.attname`,
    )
    //  ⚠️ Huit colonnes, `id` compris (cle primaire). Mon premier jet en
    //  listait 7 : il avait oublie `id`, et la migration en annoncait 5.
    expect(rows.map((r) => r.attname)).toEqual([
      'alerte_hebdo_activee',
      'calculation_mode',
      'daily_threshold',
      'enterprise_id',
      'id',
      'rate_major',
      'rate_normal',
      'weekly_threshold',
    ])
  })

  it('les défauts de paie sont ceux de la production', async () => {
    const { rows } = await db.query(
      `select a.attname as nom, pg_get_expr(d.adbin, d.adrelid) as defaut
         from pg_attrdef d
         join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        where d.adrelid = 'public.overtime_settings'::regclass`,
    )
    const parNom = Object.fromEntries(rows.map((r) => [r.nom, r.defaut]))

    expect(parNom.rate_normal).toMatch(/^25\.00/)
    expect(parNom.rate_major).toMatch(/^50\.00/)
    expect(parNom.rate_sunday).toMatch(/^100\.00/)
    expect(parNom.daily_threshold).toMatch(/^8\.00/)
    expect(parNom.weekly_threshold).toMatch(/^40\.00/)
    expect(parNom.include_weekends).toBe('false')
    expect(parNom.alerte_hebdo_activee).toBe('false')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LE CODE APPLICATIF FONCTIONNE — transposé depuis
//    `FeatureService.saveOvertimeSettings` (featureService.js:540) :
//      1. chercher par `enterprise_id`
//      2. si trouvé → update ; sinon → insert
// ═══════════════════════════════════════════════════════════════════════════
describe('l’écriture de l’application fonctionne enfin', () => {
  it('insertion initiale — la table n’existait pas, elle accepte la ligne', async () => {
    await enTantQueAdmin()
    const { rows } = await db.query(
      `insert into public.overtime_settings
         (enterprise_id, calculation_mode, daily_threshold, rate_normal, rate_major)
       values ($1, 'daily', 8.00, 20.00, 25.00)
       returning id, rate_normal`,
      [ENT_A],
    )
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].rate_normal)).toBe(20)
  })

  it('mise à jour — le chemin `existing → update` du service', async () => {
    await enTantQueAdmin()
    const { rows } = await db.query(
      `update public.overtime_settings
          set rate_normal = 22.50
        where enterprise_id = $1
        returning rate_normal`,
      [ENT_A],
    )
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].rate_normal)).toBe(22.5)
  })

  it('unicité — une seconde ligne pour la même entreprise est REFUSÉE', async () => {
    await enTantQueAdmin()
    await expect(
      db.query(
        `insert into public.overtime_settings (enterprise_id) values ($1)`,
        [ENT_A],
      ),
    ).rejects.toThrow(/unique|duplicate/i)
  })

  it('les défauts s’appliquent quand l’écran n’envoie pas tout', async () => {
    //  ⚠️ En role `postgres`, PAS en admin : les defauts sont une propriete du
    //  SCHEMA, pas une autorisation. Mon premier jet insérait en admin de A
    //  sur l'entreprise B — refusé par RLS, et le test echouait pour une
    //  raison sans rapport avec ce qu'il voulait prouver.
    await db.exec('reset role')
    const { rows } = await db.query(
      `insert into public.overtime_settings (enterprise_id) values ($1)
       returning calculation_mode, daily_threshold, rate_normal, rate_major,
                 include_weekends, auto_calculate, alerte_hebdo_activee`,
      [ENT_B],
    )
    expect(rows[0].calculation_mode).toBe('daily')
    expect(Number(rows[0].daily_threshold)).toBe(8)
    expect(Number(rows[0].rate_normal)).toBe(25)
    expect(Number(rows[0].rate_major)).toBe(50)
    expect(rows[0].include_weekends).toBe(false)
    expect(rows[0].auto_calculate).toBe(true)
    expect(rows[0].alerte_hebdo_activee).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LA TABLE NAÎT FERMÉE — c'est le point de sécurité de ce fichier
//    Recréer la table sans reproduire la fermeture reviendrait à réintroduire
//    la faille que trois lots viennent de corriger.
// ═══════════════════════════════════════════════════════════════════════════
describe('la table naît fermée', () => {
  it('RLS est active', async () => {
    const { rows } = await db.query(
      "select relrowsecurity from pg_class where oid = 'public.overtime_settings'::regclass",
    )
    expect(rows[0].relrowsecurity).toBe(true)
  })

  it('anon ne détient aucun droit', async () => {
    for (const droit of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
      const { rows } = await db.query(
        `select has_table_privilege('anon', 'public.overtime_settings', $1) as p`,
        [droit],
      )
      expect({ droit, peut: rows[0].p }).toEqual({ droit, peut: false })
    }
  })

  it('une lecture réelle sous anon est refusée', async () => {
    await endosser('anon')
    await expect(
      db.query('select count(*) from public.overtime_settings'),
    ).rejects.toThrow(/permission denied/i)
  })

  it('aucune politique permissive ouverte au rôle public', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `select policyname from pg_policies
        where schemaname = 'public' and tablename = 'overtime_settings'
          and 'public' = any (roles) and permissive = 'PERMISSIVE'`,
    )
    expect(rows).toEqual([])
  })

  it('l’admin connecté, lui, est cloisonné par entreprise', async () => {
    await enTantQueAdmin()
    const { rows } = await db.query(
      'select enterprise_id from public.overtime_settings',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].enterprise_id).toBe(ENT_A)
  })

  it('il ne peut pas écrire chez une autre entreprise', async () => {
    await enTantQueAdmin()
    await expect(
      db.query(
        `insert into public.overtime_settings (enterprise_id) values ($1)`,
        [ENT_A === ENT_A ? '33333333-3333-4333-8333-333333333333' : ENT_B],
      ),
    ).rejects.toThrow(/row-level security|violates/i)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. IDEMPOTENCE — la migration doit pouvoir s'appliquer sur la PRODUCTION,
//    où la table existe déjà avec des données.
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration est rejouable et ne détruit rien', () => {
  it('une seconde passe ne lève aucune erreur', async () => {
    await db.exec('reset role')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('les données existantes sont intactes après la seconde passe', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      'select count(*)::int as n from public.overtime_settings',
    )
    expect(rows[0].n).toBe(2)
  })

  it('et la table reste fermée après la seconde passe', async () => {
    await endosser('anon')
    await expect(
      db.query('select count(*) from public.overtime_settings'),
    ).rejects.toThrow(/permission denied/i)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. CONTRE-ÉPREUVES — la vérification de la migration mord vraiment
// ═══════════════════════════════════════════════════════════════════════════
describe('la vérification de la migration mord vraiment', () => {
  it('sans la fermeture à anon, elle REFUSE de valider', async () => {
    await db.exec('reset role')

    //  ⚠️ Cette contre-epreuve ne mordait pas au premier jet, et pour une
    //  raison interessante : sur une base NEUVE, `anon` ne recoit AUCUN droit
    //  sur une table qui vient d'etre creee. Retirer le REVOKE ne changeait
    //  donc rien et la migration validait — a juste titre.
    //  Or Supabase accorde par defaut `anon=arwdDxt` a chaque nouvelle table :
    //  c'est CE defaut qu'il faut reproduire pour que la contre-epreuve ait
    //  un sens.
    await db.exec('grant all on table public.overtime_settings to anon')

    const amputee = migrationSql.replace(
      'REVOKE ALL ON TABLE public.overtime_settings FROM anon;',
      '',
    )
    expect(amputee).not.toBe(migrationSql)

    await expect(db.exec(amputee)).rejects.toThrow(/anon/i)
    await db.exec('rollback')
    await db.exec('revoke all on table public.overtime_settings from anon')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('si le défaut de rate_normal n’est pas 25.00, elle REFUSE de valider', async () => {
    await db.exec('reset role')

    //  ⚠️ Deuxieme version de cette contre-epreuve : la premiere modifiait le
    //  `CREATE TABLE`, qui est un NO-OP puisque la table existe deja. Elle ne
    //  prouvait donc rien.
    //  Ce qu'on veut vraiment savoir : si la base porte un defaut de paie
    //  different de celui attendu, la migration s'en apercoit-elle ?
    await db.exec(
      'alter table public.overtime_settings alter column rate_normal set default 30.00',
    )

    await expect(db.exec(migrationSql)).rejects.toThrow(/rate_normal/i)

    await db.exec('rollback')
    await db.exec(
      'alter table public.overtime_settings alter column rate_normal set default 25.00',
    )
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('sans RLS, elle REFUSE de valider', async () => {
    await db.exec('reset role')
    const sansRls = migrationSql.replace(
      'ALTER TABLE public.overtime_settings ENABLE ROW LEVEL SECURITY;',
      '',
    )
    expect(sansRls).not.toBe(migrationSql)

    //  ⚠️ RLS est deja active sur la table existante : pour que la
    //  contre-epreuve morde, il faut la desactiver d'abord.
    await db.exec('alter table public.overtime_settings disable row level security')
    await expect(db.exec(sansRls)).rejects.toThrow(/RLS/i)
    await db.exec('rollback')
    await db.exec('alter table public.overtime_settings enable row level security')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })
})
