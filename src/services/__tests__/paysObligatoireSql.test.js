// src/services/__tests__/paysObligatoireSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  🌍 LE PAYS EST LA RACINE — ET IL EST OBLIGATOIRE
//
//  Décision du fondateur (round 148) : « il doit être obligatoire chez
//  En-Check qu'une entreprise se réfère à un pays car c'est de là que va
//  découler toutes les règles légales de fonctionnement. »
//
//  ⚠️ CE QUI ÉTAIT MESURÉ AVANT, sur la base de production (24/10/2026) :
//    · `enterprises.country_code` NULLABLE ;
//    · défaut `'CMR'` — un pays que PERSONNE n'a choisi ;
//    · `'CMR'` n'existe même pas dans `countries_payroll_config`, qui
//      emploie `CM`. Le défaut désignait un pays INEXISTANT ;
//    · aucune clé étrangère vers le référentiel.
//
//  Ces tests exécutent la VRAIE migration sur un Postgres (PGlite). Ils ne
//  vérifient pas un commentaire : ils vérifient que la base refuse.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = readFileSync(
  new URL(
    '../../../supabase/migrations/20261212090000_pays_obligatoire_entreprise.sql',
    import.meta.url,
  ).pathname,
  'utf8',
)

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

let db = null

/**  La table TELLE QU'ELLE ÉTAIT avant la migration : nullable, défaut 'CMR'. */
const SCHEMA_AVANT = `
  create table public.countries_payroll_config(
    id uuid primary key default gen_random_uuid(),
    country_code varchar not null unique,
    country_name varchar not null,
    currency varchar default 'XAF'
  );
  create table public.enterprises(
    id uuid primary key default gen_random_uuid(),
    name text not null,
    country_code varchar default 'CMR',
    currency varchar
  );
  insert into public.countries_payroll_config(country_code, country_name, currency) values
    ('BJ','Bénin','XOF'),
    ('CM','Cameroun','XAF'),
    ('SN','Sénégal','XOF');
`

async function base() {
  const instance = new PGlite()
  await instance.exec(SCHEMA_AVANT)
  return instance
}

afterEach(async () => {
  await db?.close()
  db = null
})

describe('le pays d’une entreprise devient obligatoire', () => {
  it('refuse une entreprise SANS pays — la migration rend la colonne NOT NULL', async () => {
    db = await base()
    await db.exec(MIGRATION)

    await expect(
      db.query(`insert into public.enterprises(name) values ('Sans pays')`),
    ).rejects.toThrow(/null value in column "country_code"/i)

    //  Et surtout : plus AUCUN pays n'est deviné.
    const refus = await db.query(
      `insert into public.enterprises(name) values ('Sans pays') returning id`,
    ).catch((e) => e)
    expect(refus).toBeInstanceOf(Error)
  }, 30000)

  it('supprime le défaut « CMR » : une entreprise ne naît plus camerounaise', async () => {
    db = await base()
    await db.exec(MIGRATION)

    const { rows } = await db.query(
      `select column_default
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'enterprises'
          and column_name = 'country_code'`,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].column_default).toBeNull()

    //  Le défaut 'CMR' désignait un pays ABSENT du référentiel (qui emploie
    //  'CM'). Il ne pouvait donc produire qu'une entreprise incohérente.
    const avant = await (await base()).query(
      `select column_default from information_schema.columns
        where table_schema='public' and table_name='enterprises'
          and column_name='country_code'`,
    )
    expect(avant.rows[0].column_default).toContain('CMR')
  }, 30000)

  it('refuse un pays absent du référentiel (clé étrangère)', async () => {
    db = await base()
    await db.exec(MIGRATION)

    await expect(
      db.query(
        `insert into public.enterprises(name, country_code) values ('Fantôme', 'ZZ')`,
      ),
    ).rejects.toThrow(/violates foreign key constraint/i)

    //  Un pays connu passe.
    const ok = await db.query(
      `insert into public.enterprises(name, country_code) values ('Vraie', 'BJ') returning country_code`,
    )
    expect(ok.rows[0].country_code).toBe('BJ')
  }, 30000)

  it('reprend la devise du pays quand elle manque — sans écraser un choix explicite', async () => {
    db = await base()
    await db.query(
      `insert into public.enterprises(name, country_code, currency) values
         ('Sans devise', 'BJ', null),
         ('Devise choisie', 'BJ', 'USD')`,
    )
    await db.exec(MIGRATION)

    const { rows } = await db.query(
      `select name, currency from public.enterprises order by name`,
    )
    const parNom = Object.fromEntries(rows.map((r) => [r.name, r.currency]))
    expect(parNom['Sans devise']).toBe('XOF')
    //  Dollarisation : c'est un choix, la migration n'y touche pas.
    expect(parNom['Devise choisie']).toBe('USD')
  }, 30000)

  it('ÉCHOUE en nommant les entreprises sans pays, plutôt que d’en inventer un', async () => {
    db = await base()
    await db.query(
      `insert into public.enterprises(name, country_code) values
         ('Alpha SARL', null),
         ('Bêta SA', '')`,
    )

    await expect(db.exec(MIGRATION)).rejects.toThrow(/PAYS MANQUANT/)

    //  Le message dit QUI est en cause : on ne demande pas de deviner.
    const erreur = await db.exec(MIGRATION).catch((e) => e)
    expect(String(erreur.message)).toContain('Alpha SARL')
    expect(String(erreur.message)).toContain('Bêta SA')
    expect(String(erreur.message)).toContain('2 entreprise(s)')

    //  Et la migration n'a RIEN laissé derrière elle : les deux lignes sont
    //  intactes, y compris celle à chaîne vide.
    const { rows } = await db.query(
      `select count(*)::int as n from public.enterprises
        where country_code is null or btrim(country_code) = ''`,
    )
    expect(rows[0].n).toBe(2)

    //  ⚠️ POURQUOI `btrim` ET PAS SEULEMENT `NOT NULL` :
    //  `''` n'est pas `NULL`. Une simple contrainte `NOT NULL` aurait
    //  laissé passer une entreprise « sans pays » saisie en chaîne vide,
    //  et le produit aurait cherché les règles d'un pays nommé ''. La
    //  migration refuse donc les deux formes.
    const vide = await db.query(
      `select count(*)::int as n from public.enterprises where country_code = ''`,
    )
    expect(vide.rows[0].n).toBe(1)
  }, 30000)

  it('les cinq entreprises réelles de la production passent sans retouche', async () => {
    db = await base()
    //  Relevé du 24/10/2026 : aucune n'est sans pays, aucune devise incohérente.
    await db.query(
      `insert into public.enterprises(name, country_code, currency) values
         ('EN-NOUS', 'BJ', 'XOF'),
         ('ENTREPRISE TEST ANNONCES', 'CM', 'XAF'),
         ('Épicerie du Port', 'SN', 'XOF'),
         ('Pharmacie Blanche Gomes', 'CG', 'XAF'),
         ('Tech Senegal', 'SN', 'XOF')`,
    )
    //  La pharmacie est au Congo : le référentiel de ce test ne le connaît pas.
    await db.query(
      `insert into public.countries_payroll_config(country_code, country_name, currency)
       values ('CG','Congo','XAF') on conflict do nothing`,
    )

    await expect(db.exec(MIGRATION)).resolves.toBeDefined()

    const { rows } = await db.query(
      `select count(*)::int as n from public.enterprises where country_code is null`,
    )
    expect(rows[0].n).toBe(0)
  }, 30000)
})
