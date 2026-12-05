// src/services/__tests__/schemaVersMigrations.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧾 L'OUTIL QUI REND LES 91 TABLES MANQUANTES CAPTURABLES
//
// LE PROBLÈME, MESURÉ EN PRODUCTION
// ────────────────────────────────────────────────────────────────────────────
//   tables dans `public` .................  129
//   tables créées par les migrations .....   38
//   tables ABSENTES du dépôt .............   91
//   colonnes 1654 · clés étrangères 165 · politiques 949 · index 403
//   déclencheurs 73 · séquences 11 · vues 2 · fonctions 322
//
//   Un environnement neuf aurait 38 tables sur 129. Il ne peut pas être
//   reconstruit.
//
// POURQUOI PAS `pg_dump`
// ────────────────────────────────────────────────────────────────────────────
//   La connexion directe est bloquée depuis cet environnement
//   (`Network is unreachable` sur le port 5432), `pg_dump` et `psql` ne sont
//   pas installés. Il reste donc une voie : demander à PostgreSQL de décrire
//   sa propre structure — c'est ce que `pg_dump` fait en interne.
//
// CE QUE CE FICHIER PROUVE
// ────────────────────────────────────────────────────────────────────────────
//   1. le tableau de bord compte les bonnes familles d'objets ;
//   2. le DDL généré **se rejoue** dans une base vierge ;
//   3. la table recréée est **identique** à l'originale : colonnes, types,
//      NOT NULL, défauts, contraintes, index ;
//   4. les pièges qui font échouer pg_dump sont évités — et ils ont été
//      trouvés par ce test, pas par relecture :
//        • `ADD CONSTRAINT ... NOT NULL` n'est pas une syntaxe valide ;
//        • une clé étrangère vers la table elle-même exige que la clé primaire
//          soit déjà posée (sinon « no unique constraint matching given keys ») ;
//        • le bloc RLS était assemblé avec un `\n` littéral.
//   5. l'outil est en LECTURE SEULE : il ne modifie rien.
//
// ⚠️ Ce que l'outil ne couvre pas, et qui reste à faire : le corps des 322
// fonctions, les GRANT précis par objet, et les données (10 Mo). C'est un
// outil de lecture, pas une migration.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const OUTIL = 'supabase/audit/schema_vers_migrations.sql'

let db
let outilSql

/**
 * Une table volontairement piégeuse : clé primaire, clé étrangère vers
 * elle-même, contrainte d'unicité nommée, index, politique RLS, défauts.
 * Si le générateur produit du SQL invalide, c'est ici qu'on le voit.
 */
const TABLE_PIEGE = `
  create table public.essai (
    id        uuid primary key default gen_random_uuid(),
    nom       text not null,
    montant   numeric(5,2) default 25.00,
    actif     boolean not null default true,
    parent    uuid references public.essai(id) on delete cascade,
    constraint u_essai_nom unique (nom)
  );
  alter table public.essai enable row level security;
  create policy p_essai on public.essai
    as permissive for select to authenticated using (true);
  create index idx_essai_nom on public.essai(nom);
`

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated;')
  await db.exec(TABLE_PIEGE)
  outilSql = readFileSync(OUTIL, 'utf8')
})

afterAll(async () => {
  await db?.close()
})

/** Récapitulatif comparable d'une table : colonnes + contraintes + index. */
async function empreinte(database) {
  const colonnes = await database.query(
    `select a.attname
            || ':' || format_type(a.atttypid, a.atttypmod)
            || ':' || a.attnotnull
            || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') as c
       from pg_attribute a
       left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = 'public.essai'::regclass
        and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
  )
  const contraintes = await database.query(
    `select k.conname || '=' || pg_get_constraintdef(k.oid) as c
       from pg_constraint k
      where k.conrelid = 'public.essai'::regclass
        and k.contype <> 'n'
      order by k.conname`,
  )
  return {
    colonnes: colonnes.rows.map((r) => r.c),
    contraintes: contraintes.rows.map((r) => r.c),
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. L'OUTIL S'INSTALLE ET NE MODIFIE RIEN
// ═══════════════════════════════════════════════════════════════════════════
describe('l’outil d’audit', () => {
  it('s’installe sans erreur sur un schéma vierge', async () => {
    await expect(db.exec(outilSql)).resolves.not.toThrow()
  })

  it('il est en LECTURE SEULE : il ne crée ni ne modifie aucune table métier', async () => {
    //  Seules les deux fonctions de l'outil ont été ajoutées.
    const { rows } = await db.query(
      `select count(*)::int as n
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`,
    )
    //  1 table métier (essai) — les fonctions ne comptent pas.
    expect(rows[0].n).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LE TABLEAU DE BORD
// ═══════════════════════════════════════════════════════════════════════════
describe('le tableau de bord', () => {
  it('rend une ligne par famille d’objet attendue', async () => {
    const { rows } = await db.query('select * from public.audit_schema_ecart()')
    const familles = rows.map((r) => r.famille)
    expect(familles).toEqual([
      'tables',
      'colonnes',
      'cles_etrangeres',
      'politiques_rls',
      'index',
      'declencheurs',
      'sequences',
      'vues',
      'fonctions',
    ])
  })

  it('compte correctement la table de test et son absence du dépôt', async () => {
    const { rows } = await db.query(
      "select * from public.audit_schema_ecart() where famille = 'tables'",
    )
    expect(rows[0].total).toBe(1)
    expect(rows[0].dans_depot).toBe(0)
    expect(rows[0].absent).toBe(1)
    expect(rows[0].exemples).toBe('essai')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LE DDL GÉNÉRÉ SE REJOUE — c'est le cœur de l'outil
// ═══════════════════════════════════════════════════════════════════════════
describe('le DDL généré', () => {
  let ddl

  it('est produit pour une table existante', async () => {
    const { rows } = await db.query(
      "select public.ddl_objet('public', 'essai') as ddl",
    )
    ddl = rows[0].ddl
    expect(ddl).toContain('CREATE TABLE IF NOT EXISTS public.essai')
  })

  it('ne renvoie rien pour une table absente', async () => {
    const { rows } = await db.query(
      "select public.ddl_objet('public', 'table_qui_n_existe_pas') as ddl",
    )
    expect(rows[0].ddl).toBe(null)
  })

  it('ne contient AUCUN NOT NULL posé par ALTER CONSTRAINT (syntaxe invalide)', async () => {
    expect(ddl).not.toMatch(/ADD CONSTRAINT \w+ NOT NULL/)
  })

  it('ne contient aucun antislash-n littéral (bug d’assemblage corrigé)', async () => {
    expect(ddl).not.toContain('\\n')
  })

  it('se rejoue dans une base VIERGE sans erreur', async () => {
    const vierge = new PGlite()
    await vierge.exec('create role anon; create role authenticated;')
    try {
      await expect(vierge.exec(ddl)).resolves.not.toThrow()
    } finally {
      await vierge.close()
    }
  })

  it('reproduit une table IDENTIQUE : colonnes, types, NOT NULL, défauts', async () => {
    const vierge = new PGlite()
    await vierge.exec('create role anon; create role authenticated;')
    await vierge.exec(ddl)
    try {
      const original = await empreinte(db)
      const copie = await empreinte(vierge)
      expect(copie.colonnes).toEqual(original.colonnes)
    } finally {
      await vierge.close()
    }
  })

  it('reproduit les contraintes à l’identique — dont une clé étrangère réflexive', async () => {
    const vierge = new PGlite()
    await vierge.exec('create role anon; create role authenticated;')
    await vierge.exec(ddl)
    try {
      const original = await empreinte(db)
      const copie = await empreinte(vierge)
      //  La clé primaire, l'unicité ET la clé étrangère vers soi-même.
      expect(copie.contraintes).toEqual(original.contraintes)
      expect(copie.contraintes.some((c) => c.includes('FOREIGN KEY'))).toBe(true)
      expect(copie.contraintes.some((c) => c.includes('PRIMARY KEY'))).toBe(true)
    } finally {
      await vierge.close()
    }
  })

  it('conserve l’index et la politique RLS', async () => {
    const vierge = new PGlite()
    await vierge.exec('create role anon; create role authenticated;')
    await vierge.exec(ddl)
    try {
      const idx = await vierge.query(
        "select indexname from pg_indexes where schemaname='public' and tablename='essai'",
      )
      expect(idx.rows.map((r) => r.indexname)).toContain('idx_essai_nom')

      const pol = await vierge.query(
        'select policyname from pg_policies where schemaname=$1 and tablename=$2',
        ['public', 'essai'],
      )
      expect(pol.rows.map((r) => r.policyname)).toContain('p_essai')

      const rls = await vierge.query(
        "select relrowsecurity from pg_class where oid='public.essai'::regclass",
      )
      expect(rls.rows[0].relrowsecurity).toBe(true)
    } finally {
      await vierge.close()
    }
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. LE GÉNÉRATEUR NE DÉBORDE PAS
// ═══════════════════════════════════════════════════════════════════════════
describe('le générateur reste dans son périmètre', () => {
  it('le DDL d’une table ne contient aucun ordre sur une AUTRE table', async () => {
    const { rows } = await db.query(
      "select public.ddl_objet('public', 'essai') as ddl",
    )
    const autresTables = rows[0].ddl.match(/CREATE TABLE[^(]*/g) || []
    expect(autresTables).toHaveLength(1)
    expect(autresTables[0]).toContain('essai')
  })
})
