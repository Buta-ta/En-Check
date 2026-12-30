// src/services/__tests__/socleLectureEntrepriseSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE SOCLE, LU PAR CELUI QUI CALCULE (Postgres réel)
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI CE FICHIER
//   `baremeDuSocle` lit `encheck_socle_lignes`. Cette RPC levait `42501` pour
//   tout compte qui n'était pas super-administrateur — donc pour CHAQUE calcul
//   de paie d'un client. Brancher le service sans toucher à la RLS aurait
//   produit, en production, un `aucune règle` silencieux sur toute la ligne.
//
//   On exécute donc la migration de R1 PUIS celle de ce lot, dans un PGlite,
//   et on vérifie les droits par le ROLE, pas par un objet JavaScript.
//
// ⚠️ LE BANC REPRODUIT LES FONCTIONS D'IDENTITÉ DE LA PRODUCTION
//    (`current_admin_id`, `encheck_est_super_admin`,
//    `admin_has_access_to_enterprise`), avec `security definer` — comme la
//    migration 20261025000009. Une première version de ce fichier ne les
//    avait pas : la politique appelait alors `encheck_est_super_admin()` sous
//    le rôle `authenticated`, qui n'a aucun droit sur `public.admins`, et le
//    test recevait « permission denied for table admins » au lieu du verdict.
//    Ce n'était pas un bug du code testé : c'était le banc qui mentait.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION_R1 = 'supabase/migrations/20261215090000_socle_juridique_versionne.sql'
const MIGRATION_191 = 'supabase/migrations/20261217090000_socle_lecture_entreprise.sql'
const MIGRATION_MULTI = 'supabase/migrations/20261229090000_socle_regle_sources_multi.sql'

const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CLIENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENT = '11111111-1111-4111-8111-111111111111'
const AUTRE_ENT = '22222222-2222-4222-8222-222222222222'

let db
let sourceLue

/** Endosse un compte : super-admin ou client. */
async function endosser(adminId) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', $1, false)", [adminId])
  await db.exec('set role authenticated')
}

/** Redevenir propriétaire — pour semer des données. */
async function proprietaire() {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', '', false)")
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create table public.admins (id uuid primary key, role text not null, is_active boolean not null default true);

    --  ⚠️ SECURITY DEFINER, comme en production. Sans cela, la politique RLS
    --     ne pourrait pas lire public.admins sous le rôle authenticated.
    create or replace function public.encheck_admin_channel_allowed() returns boolean
      language sql stable security definer set search_path = pg_catalog, public as $$ select true $$;

    create or replace function public.current_admin_id() returns uuid
      language sql stable security definer set search_path = pg_catalog, public as $$
        select nullif(current_setting('app.admin_id', true), '')::uuid
      $$;

    create or replace function public.is_super_admin() returns boolean
      language sql stable security definer set search_path = pg_catalog, public as $$
        select exists(select 1 from public.admins a where a.id = public.current_admin_id() and a.role = 'super_admin')
      $$;

    create or replace function public.encheck_est_super_admin() returns boolean
      language sql stable security definer set search_path = pg_catalog, public as $$
        select public.is_super_admin()
      $$;

    --  La vraie définition de production (migration 20261025000009) : elle
    --  s'appuie sur la table de rattachement. On la reproduit à l'identique,
    --  table comprise.
    create table public.admin_entreprises (
      admin_id uuid not null, enterprise_id uuid not null, is_active boolean not null default true,
      primary key (admin_id, enterprise_id)
    );

    create or replace function public.admin_has_access_to_enterprise(target_enterprise_id uuid)
      returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
        select exists(select 1 from public.admins a where a.id = public.current_admin_id() and
          (a.role='super_admin' or exists(select 1 from public.admin_entreprises ae
             where ae.admin_id = a.id and ae.enterprise_id = target_enterprise_id and ae.is_active is true)));
      $$;

    grant execute on function public.encheck_admin_channel_allowed(), public.current_admin_id(),
      public.is_super_admin(), public.encheck_est_super_admin(),
      public.admin_has_access_to_enterprise(uuid) to authenticated, anon, service_role;

    insert into public.admins (id, role) values ('${SUPER}', 'super_admin'), ('${CLIENT}', 'admin');
    insert into public.admin_entreprises (admin_id, enterprise_id) values ('${CLIENT}', '${ENT}');
  `)

  //  R1, puis le lot 191 — dans cet ordre, comme en production.
  await db.exec(readFileSync(MIGRATION_R1, 'utf8'))
  await db.exec(readFileSync(MIGRATION_191, 'utf8'))
  await db.exec(readFileSync(MIGRATION_MULTI, 'utf8'))

  //  Une source lue, et trois règles : une légale, une d'entreprise, une
  //  nominative. Les deux dernières servent de témoins.
  await proprietaire()
  const s = await db.query(
    `insert into public.encheck_socle_sources (pays_code, cle, nature, reference, preuve, lu_le)
     values ('BJ', 'loi_test', 'LOI', 'Loi fictive n° 2000-01 du 1er janvier 2000 — articles 142, 147', 'LU', '2026-01-15')
     returning id`,
  )
  sourceLue = s.rows[0].id

  await db.query(
    `insert into public.encheck_socle_regles
       (pays_code, domaine, cle, valeur, unite, article_cite, source_id, date_effet, nature_regle)
     values
       ('BJ', 'heures_supplementaires', 'majoration_41_48', 12, '%', 'art. 147', $1, '2026-01-01', 'legale'),
       ('BJ', 'heures_supplementaires', 'majoration_cachee_entreprise', 99, '%', 'art. 147', $1, '2026-01-01', 'entreprise'),
       ('BJ', 'heures_supplementaires', 'majoration_cachee_nominative', 77, '%', 'art. 147', $1, '2026-01-01', 'nominative')`,
    [sourceLue],
  )
})

afterAll(async () => {
  await db?.close()
})

describe('1. R1 : le super-administrateur lisait déjà', () => {
  it('lit la règle légale', async () => {
    await endosser(SUPER)
    const { rows } = await db.query("select * from public.encheck_socle_lignes('BJ', '2026-06-01')")
    expect(rows.length).toBe(1)
    expect(Number(rows[0].valeur)).toBe(12)
  })
})

describe('2. ⭐ Le lot 191 : un administrateur d’entreprise peut calculer', () => {
  it('lit les règles légales de son pays — c’est ce que le calcul exige', async () => {
    await endosser(CLIENT)
    const { rows } = await db.query("select * from public.encheck_socle_lignes('BJ', '2026-06-01')")
    //  Avant ce lot : `42501`. Après : une ligne, la bonne.
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].valeur)).toBe(12)
    expect(rows[0].cle).toBe('majoration_41_48')
  })

  it('lit la SOURCE de la règle — sans elle, la valeur ne se fonde pas', async () => {
    await endosser(CLIENT)
    const { rows } = await db.query(
      'select reference, preuve from public.encheck_socle_sources where id = $1',
      [sourceLue],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].preuve).toBe('LU')
  })

  it('la règle à une date répond aussi', async () => {
    await endosser(CLIENT)
    const { rows } = await db.query(
      "select * from public.encheck_socle_a_la_date('BJ', 'heures_supplementaires', 'majoration_41_48', '2026-06-01')",
    )
    //  ⚠️ R1 REND 'legale', PAS 'socle'. J'avais écrit l'inverse dans le test
    //     ET dans un commentaire de migration ; le banc SQL l'a vu. Le mot
    //     compte : le service compare à 'aucune'.
    expect(rows[0].origine).toBe('legale')
    expect(Number(rows[0].valeur)).toBe(12)
  })
})

describe('3. 🔴 Ce qui reste fermé le reste vraiment', () => {
  it('les règles « entreprise » et « nominative » ne sortent PAS de la RPC', async () => {
    await endosser(CLIENT)
    const { rows } = await db.query("select cle from public.encheck_socle_lignes('BJ', '2026-06-01')")
    const cles = rows.map((r) => r.cle)
    expect(cles).not.toContain('majoration_cachee_entreprise')
    expect(cles).not.toContain('majoration_cachee_nominative')
  })

  it('⚠️ et une lecture DIRECTE de la table ne les voit pas non plus', async () => {
    await endosser(CLIENT)
    //  C'est le test qui compte : la RPC filtre, mais qu'en est-il de la RLS ?
    //  Une politique qui laisserait passer tout serait contournée par un
    //  `from('encheck_socle_regles')` depuis le navigateur.
    const { rows } = await db.query('select cle, nature_regle from public.encheck_socle_regles')
    expect(rows).toHaveLength(1)
    expect(rows[0].nature_regle).toBe('legale')
  })

  it('un compte d’entreprise n’écrit toujours PAS', async () => {
    await endosser(CLIENT)
    await expect(
      db.exec("update public.encheck_socle_regles set valeur = 99 where cle = 'majoration_41_48'"),
    ).rejects.toThrow()
  })

  it('un compte d’entreprise ne peut pas écrire par la RPC non plus', async () => {
    await endosser(CLIENT)
    await expect(
      db.query(
        `select public.encheck_socle_ecrire('BJ','heures_supplementaires','majoration_41_48',99,'%','art. 147',$1,'un motif suffisamment long','2026-06-01')`,
        [sourceLue],
      ),
    ).rejects.toThrow(/super-administrateur/i)
  })
})

describe('4. anon ne lit rien', () => {
  it('la RPC refuse un visiteur non connecté', async () => {
    await db.exec('reset role')
    await db.query("select set_config('app.admin_id', '', false)")
    await db.exec('set role anon')
    await expect(
      db.query("select * from public.encheck_socle_lignes('BJ', '2026-06-01')"),
    ).rejects.toThrow()
    await db.exec('reset role')
  })
})

describe('5. La migration est rejouable', () => {
  it('l’appliquer deux fois ne lève pas', async () => {
    await db.exec('reset role')
    await expect(db.exec(readFileSync(MIGRATION_191, 'utf8'))).resolves.toBeDefined()
    await expect(db.exec(readFileSync(MIGRATION_MULTI, 'utf8'))).resolves.toBeDefined()
  })
})

describe('6. Projection multi-sources par règle — PGlite isolé', () => {
  it('refuse une clé de pays vide au lieu de renvoyer un résultat ambigu', async () => {
    await endosser(SUPER)
    await expect(db.query("select * from public.encheck_socle_lignes_multi('', '2026-06-01')")).rejects.toThrow(/pays obligatoire/i)
  })

  it('retourne des liens vides explicitement, sans hériter le legacy source_id', async () => {
    await endosser(SUPER)
    const { rows } = await db.query("select cle, source_id, sources from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(rows).toHaveLength(1)
    expect(rows[0].source_id).toBe(sourceLue)
    expect(rows[0].sources).toEqual([])
  })

  it('renvoie tous les liens avec UUID réel, rôle, article, version et applicabilité', async () => {
    await proprietaire()
    const { rows: rules } = await db.query("select id from public.encheck_socle_regles where cle='majoration_41_48' and nature_regle='legale'")
    await db.query(`insert into public.encheck_socle_regle_sources
      (regle_id, source_id, role, article_cite, version_reference, applicabilite, applicabilite_base, motif_maj)
      values ($1, $2, 'fondement', 'art. 147', 'loi-test-v1', 'established', 'fixture PGlite', 'fixture de test isolé')`, [rules[0].id, sourceLue])
    await endosser(SUPER)
    const { rows } = await db.query("select sources from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(rows[0].sources).toHaveLength(1)
    expect(rows[0].sources[0]).toMatchObject({ sourceId: sourceLue, countryCode: 'BJ', role: 'fondement', article: 'art. 147', sourceVersion: 'loi-test-v1', applicability: 'established' })
  })

  it('refuse l’association d’une source d’un autre pays', async () => {
    await proprietaire()
    const { rows: ruleRows } = await db.query("select id from public.encheck_socle_regles where cle='majoration_41_48' and nature_regle='legale'")
    const { rows: sourceRows } = await db.query(`insert into public.encheck_socle_sources
      (pays_code, cle, nature, reference, preuve, lu_le)
      values ('TG', 'loi_test_tg', 'LOI', 'Loi test Togo', 'LU', '2026-01-15') returning id`)
    await expect(db.query(`insert into public.encheck_socle_regle_sources
      (regle_id, source_id, role, article_cite, version_reference, motif_maj)
      values ($1, $2, 'fondement', 'art. 1', 'v1', 'fixture de test isolé')`, [ruleRows[0].id, sourceRows[0].id])).rejects.toThrow(/pays incoherent/i)
  })

  it('la RPC résout la clé source, journalise les créations/modifications et refuse les erreurs', async () => {
    await endosser(SUPER)
    const { rows: rules } = await db.query("select id from public.encheck_socle_regles where cle='majoration_41_48' and nature_regle='legale'")
    const args = [rules[0].id, 'loi_test', 'fondement', 'art. 147', 'loi-test-v1', null, null, 'established', 'support fictif PGlite', 'fixture de recette isolée']
    const { rows: first } = await db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) id`, args)
    const { rows: second } = await db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) id`, [...args.slice(0, 9), 'mise à jour fixture isolée'])
    expect(second[0].id).toBe(first[0].id)
    const { rows: audits } = await db.query('select operation, motif from public.encheck_socle_regle_sources_audit where lien_id=$1 order by cree_le, id', [first[0].id])
    expect(audits).toHaveLength(3)
    expect(audits.map((a) => a.operation)).toEqual(['INSERT', 'UPDATE', 'UPDATE'])
    await db.query('select public.encheck_socle_regle_source_desactiver($1,$2)', [first[0].id, 'correction explicite de la provenance'])
    await endosser(SUPER)
    const { rows: inactive } = await db.query("select sources from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(inactive[0].sources).toEqual([])
    await db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, args)
    const { rows: reactivated } = await db.query("select sources from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(reactivated[0].sources).toHaveLength(1)
    await expect(db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [rules[0].id, 'missing_key', ...args.slice(2, 9), 'un lien ne peut pas être écrit sans source'])).rejects.toThrow(/source absente/i)
    await expect(db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [rules[0].id, 'loi_test', 'fondement', null, 'v1', null, null, 'established', 'support', 'motif suffisamment long'])).rejects.toThrow(/article et version/i)
    await proprietaire()
    await db.query(`insert into public.encheck_socle_sources (pays_code, cle, nature, reference, preuve, lu_le)
      values (null, 'loi_test', 'SUPRANATIONAL', 'Source supranationale fictive', 'LU', '2026-01-15')`)
    await endosser(SUPER)
    await expect(db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [...args.slice(0, 1), 'loi_test', ...args.slice(2)])).rejects.toThrow(/source ambigue/i)
  })

  it('écrit et projette les métadonnées de support, version et revue; les inconnues restent explicites', async () => {
    await proprietaire()
    await db.query(`insert into public.encheck_socle_sources (pays_code, cle, nature, reference, preuve, lu_le)
      values ('BJ', 'loi_meta_test', 'LOI', 'Source de métadonnées fictive', 'LU', '2026-01-15')`)
    await endosser(SUPER)
    const { rows: rules } = await db.query("select id from public.encheck_socle_regles where cle='majoration_41_48' and nature_regle='legale'")
    const meta = { supportType: 'secondary_reproduction', independenceStatus: 'unknown', versionStatus: 'unknown', effectiveFrom: null, effectiveTo: null, amendmentStatus: 'unknown', humanReviewStatus: 'not_reviewed' }
    await db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`, [rules[0].id, 'loi_meta_test', 'fondement', 'art. 147', 'version déclarée inconnue', null, null, 'unknown', null, 'fixture métadonnées inconnues', JSON.stringify(meta)])
    const { rows } = await db.query("select sources from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(rows[0].sources[0]).toMatchObject({ supportType: 'secondary_reproduction', independenceStatus: 'unknown', versionStatus: 'unknown', amendmentStatus: 'unknown', humanReviewStatus: 'not_reviewed' })
  })

  it('un compte non super-admin ne peut pas écrire de lien', async () => {
    await endosser(CLIENT)
    await expect(db.query(`select public.encheck_socle_regle_source_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'loi_test', 'fondement', 'art. 1', 'v1', null, null, 'unknown', null, 'motif suffisamment long'])).rejects.toThrow(/super-administrateur/i)
  })

  it('un compte authentifié peut lire les liens des règles légales, jamais anon', async () => {
    await endosser(CLIENT)
    const { rows } = await db.query("select * from public.encheck_socle_lignes_multi('BJ', '2026-06-01') where cle='majoration_41_48'")
    expect(rows).toHaveLength(1)
    const { rows: links } = await db.query('select * from public.encheck_socle_regle_sources')
    expect(links).toHaveLength(2)
    await db.exec('reset role')
    await db.query("select set_config('app.admin_id', '', false)")
    await db.exec('set role anon')
    await expect(db.query("select * from public.encheck_socle_lignes_multi('BJ', '2026-06-01')")).rejects.toThrow()
    await db.exec('reset role')
  })
})
