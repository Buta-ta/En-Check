// src/services/__tests__/essaiContratSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUGE 4 — LA PÉRIODE D'ESSAI EXISTE EN BASE, POUR DE VRAI
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI CE FICHIER EXISTE
//   La fiche salarié écrit `essai_jours` et `essai_renouvele` depuis R4.
//   Aucune migration ne créait ces colonnes : en production, l'écriture aurait
//   échoué avec « column does not exist » — au moment d'enregistrer une fiche,
//   c'est-à-dire au pire endroit. Et un banc qui ne monte que des objets JS
//   n'aurait jamais vu la faute.
//
//   Ces tests exécutent la MIGRATION dans un Postgres réel (PGlite). Ils ne
//   testent pas le droit : ils testent que la donnée dont le droit a besoin
//   peut exister, et qu'elle ne peut pas contenir n'importe quoi.
//
// ⚠️ Le banc crée une table `public.employees` MINIMALE avant la migration :
//    la vraie table est créée hors migrations (projet initial). On ne reproduit
//    que les colonnes que la migration touche, pour que le test reste lisible.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = 'supabase/migrations/20261216090000_essai_contrat_colonnes.sql'

let db

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create table public.employees (
      id uuid primary key default gen_random_uuid(),
      first_name text not null default 'Test',
      last_name text not null default 'SALARIE'
    );
  `)
})

afterAll(async () => {
  await db?.close()
})

async function appliquerMigration() {
  await db.exec(readFileSync(MIGRATION, 'utf8'))
}

describe('1. Les colonnes existent après la migration', () => {
  beforeAll(appliquerMigration)

  it('essai_jours et essai_renouvele sont présentes', async () => {
    const { rows } = await db.query(`
      select column_name, data_type, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public' and table_name = 'employees'
        and column_name in ('essai_jours', 'essai_renouvele')
      order by column_name
    `)
    expect(rows.map((r) => r.column_name)).toEqual(['essai_jours', 'essai_renouvele'])
    expect(rows.every((r) => r.data_type === 'integer' || r.data_type === 'boolean')).toBe(true)
  })

  it('⚠️ essai_jours est NULLABLE : « non renseigné » doit rester possible', async () => {
    const { rows } = await db.query(`
      select is_nullable from information_schema.columns
      where table_name = 'employees' and column_name = 'essai_jours'
    `)
    expect(rows[0].is_nullable).toBe('YES')
  })

  it('essai_renouvele vaut false par défaut — « non » est une réponse, pas une absence', async () => {
    const { rows } = await db.query(`
      select column_default from information_schema.columns
      where table_name = 'employees' and column_name = 'essai_renouvele'
    `)
    expect(String(rows[0].column_default)).toContain('false')
  })
})

describe('2. La contrainte de bornes refuse l’absurde', () => {
  beforeEach(async () => {
    await db.exec('delete from public.employees;')
  })

  it('accepte une durée normale', async () => {
    //  ⚠️ `db.exec` REND un tableau de résultats (même vide) : asserter
    //     `toBeUndefined()` échoue alors que l'insertion a réussi. Ce qu'on
    //     veut prouver, c'est l'ABSENCE DE LEVÉE.
    await expect(
      db.exec("insert into public.employees (essai_jours) values (30);"),
    ).resolves.toBeDefined()
  })

  it('accepte NULL et 0 — deux choses différentes, toutes deux valides', async () => {
    await expect(
      db.exec('insert into public.employees (essai_jours) values (null);'),
    ).resolves.toBeDefined()
    await expect(
      db.exec('insert into public.employees (essai_jours) values (0);'),
    ).resolves.toBeDefined()
  })

  it('refuse une durée négative', async () => {
    await expect(
      db.exec('insert into public.employees (essai_jours) values (-1);'),
    ).rejects.toThrow()
  })

  it('refuse au-delà de 365 jours — ce n’est plus un essai, c’est un autre contrat', async () => {
    await expect(
      db.exec('insert into public.employees (essai_jours) values (400);'),
    ).rejects.toThrow()
  })

  it('⚠️ et la borne ne juge PAS le droit : 120 jours passent en base', async () => {
    //  120 jours dépassent la limite de la CCT pour un employé (30 j). La base
    //  les accepte quand même : c'est le CONTRÔLE qui le dit, avec son article.
    //  Une contrainte SQL qui refuserait 120 jours empêcherait l'employeur de
    //  saisir ce qu'il a signé — et le produit doit pouvoir le lui montrer.
    await expect(
      db.exec('insert into public.employees (essai_jours) values (120);'),
    ).resolves.toBeDefined()
  })
})

describe('3. La migration est rejouable', () => {
  it('l’appliquer deux fois ne lève pas', async () => {
    //  ⚠️ `add column if not exists` ET `drop constraint if exists` : une
    //     migration rejouée sur une base de recette ne doit pas casser. C'est
    //     la façon dont ce dépôt rattrape une migration déjà passée.
    await expect(appliquerMigration()).resolves.toBeUndefined()
  })
})
