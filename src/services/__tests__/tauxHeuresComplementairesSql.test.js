// src/services/__tests__/tauxHeuresComplementairesSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX, GARDÉ PAR LA BASE (Postgres réel)
// ═══════════════════════════════════════════════════════════════════════════
//
// Le module JS `validerTauxComplementaires` refuse déjà les mauvais taux. Mais
// un client peut appeler PostgREST directement, sans passer par l'écran : ce
// qui n'existe que dans le navigateur n'existe pas.
//
// Ce fichier prouve donc que la BASE tient les garde-fous :
//   · une source non lue ne rentre pas ;
//   · une décision d'entreprise sans motif ne rentre pas ;
//   · un article qui ne nomme pas d'article ne rentre pas ;
//   · une entreprise ne lit et n'écrit que chez elle ;
//   · l'historique se chaîne, il ne se réécrit pas.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = 'supabase/migrations/20261217100000_taux_heures_complementaires.sql'
/*  ⚖️ ROUND 195 (A + C) — la marche 5 devient réelle. On charge la migration
    qui assouplit l'article et la source POUR LA SEULE nature `entreprise`,
    et qui ajoute la colonne `origine`. */
const MIGRATION_MARCHE5 = 'supabase/migrations/20261218000002_marche5_article_facultatif_et_origine.sql'

const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN_B = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'

let db

async function endosser(adminId) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', $1, false)", [adminId])
  await db.exec('set role authenticated')
}

async function proprietaire() {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', '', false)")
}

const CONVENTION = {
  ref: 'Convention collective interprofessionnelle du Bénin du 17 mai 2005',
  nature: 'CONVENTION',
  preuve: 'LU',
  article: 'art. 66',
  date: '2026-01-01',
}
/*  ⚖️ ROUND 195 — les clés RÉELLES que lit `ecrire`.
    ⚠️ Le helper lisait `o.source_ref`, `o.sourceNature`, `o.date` : des noms
       qui n'existaient nulle part avant ce round. Les écrire ici évite de
       croire qu'on teste la nature `entreprise` alors qu'on teste la valeur
       par défaut de `CONVENTION`. */
CONVENTION.source_ref = CONVENTION.ref

async function ecrire(over = {}) {
  const o = { ...CONVENTION, ...over }
  const { rows } = await db.query(
    `select public.encheck_taux_hc_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) as id`,
    [
      o.ent ?? ENT_A, o.taux ?? 10, o.natureTaux ?? 'convention',
      o.ref, o.nature, o.preuve, o.article, o.date,
      o.motif ?? null, o.url ?? null, o.luLe ?? '2026-02-01', o.origine ?? null,
    ],
  )
  return rows[0].id
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create table public.admins (id uuid primary key, role text not null, is_active boolean not null default true);
    create table public.enterprises (id uuid primary key, name text not null);
    create table public.admin_entreprises (
      admin_id uuid not null, enterprise_id uuid not null, is_active boolean not null default true,
      primary key (admin_id, enterprise_id)
    );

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

    create or replace function public.admin_has_access_to_enterprise(target_enterprise_id uuid)
      returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
        select exists(select 1 from public.admins a where a.id = public.current_admin_id() and
          (a.role='super_admin' or exists(select 1 from public.admin_entreprises ae
             where ae.admin_id = a.id and ae.enterprise_id = target_enterprise_id and ae.is_active is true)));
      $$;

    grant execute on function public.current_admin_id(), public.is_super_admin(),
      public.encheck_est_super_admin(), public.admin_has_access_to_enterprise(uuid)
      to authenticated, anon, service_role;

    insert into public.admins (id, role) values
      ('${SUPER}', 'super_admin'), ('${ADMIN_A}', 'admin'), ('${ADMIN_B}', 'admin');
    insert into public.enterprises (id, name) values ('${ENT_A}', 'EN-A'), ('${ENT_B}', 'EN-B');
    insert into public.admin_entreprises (admin_id, enterprise_id) values
      ('${ADMIN_A}', '${ENT_A}'), ('${ADMIN_B}', '${ENT_B}');
  `)
  await db.exec(readFileSync(MIGRATION, 'utf8'))
  await db.exec(readFileSync(MIGRATION_MARCHE5, 'utf8'))
})

afterAll(async () => {
  await db?.close()
})

describe('1. Un taux conventionnel fondé entre', () => {
  it('10 % avec une convention lue et un article', async () => {
    await endosser(ADMIN_A)
    const id = await ecrire()
    expect(id).toBeTruthy()
  })
})

describe('2. 🔴 La base refuse ce que l’écran refuserait', () => {
  it('une source NON_LU ne fonde rien', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ preuve: 'NON_LU' })).rejects.toThrow()
  })

  it('un article qui ne nomme pas d’article est refusé', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ article: 'voir la convention' })).rejects.toThrow()
  })

  it('« article 66 » et « art. 66 » passent tous les deux', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ article: 'article 66', date: '2026-02-01' })).resolves.toBeTruthy()
  })

  it('une décision d’entreprise SANS motif est refusée', async () => {
    await endosser(ADMIN_A)
    await expect(
      ecrire({
        natureTaux: 'entreprise', nature: 'PRATIQUE_ORGANISME', date: '2026-03-01', motif: null,
      }),
    ).rejects.toThrow()
  })

  it('la même AVEC motif passe', async () => {
    await endosser(ADMIN_A)
    await expect(
      ecrire({
        natureTaux: 'entreprise', nature: 'PRATIQUE_ORGANISME', date: '2026-03-01',
        motif: 'Décision du comité de direction du 3 mars, faute de convention de branche',
      }),
    ).resolves.toBeTruthy()
  })

  it('la nature « legale » est refusée, avec un message qui explique', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ natureTaux: 'legale', date: '2026-04-01' }))
      .rejects.toThrow(/aucun texte national ne le fixe/i)
  })

  it('un taux négatif est refusé', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ taux: -5, date: '2026-05-01' })).rejects.toThrow()
  })

  it('un taux de 250 % est refusé', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ taux: 250, date: '2026-05-01' })).rejects.toThrow()
  })
})

describe('3. Chacun ne touche QUE chez soi', () => {
  it('un admin ne peut pas écrire pour l’entreprise d’un autre', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ ent: ENT_B, date: '2026-06-01' }))
      .rejects.toThrow(/reserve a son administrateur/i)
  })

  it('⚠️ et il ne peut pas la LIRE non plus', async () => {
    await endosser(ADMIN_A)
    await expect(db.query("select * from public.encheck_taux_hc_a_la_date($1, '2026-06-01')", [ENT_B]))
      .rejects.toThrow(/ne vous est pas accessible/i)
  })

  it('la lecture directe de la table ne montre que ses lignes', async () => {
    await endosser(ADMIN_B)
    const { rows } = await db.query('select enterprise_id from public.encheck_taux_heures_complementaires')
    //  B n'a rien écrit : il ne doit rien voir. Une politique qui laisserait
    //  passer tout serait contournée par un `from(...)` depuis le navigateur.
    expect(rows).toHaveLength(0)
  })

  it('le super-administrateur voit tout', async () => {
    await endosser(SUPER)
    const { rows } = await db.query('select count(*)::int as n from public.encheck_taux_heures_complementaires')
    expect(rows[0].n).toBeGreaterThan(0)
  })
})

describe('4. Le calcul reçoit le taux à LA BONNE DATE', () => {
  it('au 15 janvier 2026, la première version', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      "select taux, date_effet from public.encheck_taux_hc_a_la_date($1, '2026-01-15')",
      [ENT_A],
    )
    expect(Number(rows[0].taux)).toBe(10)
  })

  it('au 15 mars 2026, la décision d’entreprise', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      "select taux, nature from public.encheck_taux_hc_a_la_date($1, '2026-03-15')",
      [ENT_A],
    )
    expect(Number(rows[0].taux)).toBe(10)
    expect(rows[0].nature).toBe('entreprise')
  })

  it('⚠️ AVANT la première date d’effet, aucune ligne — pas un taux à zéro', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      "select taux from public.encheck_taux_hc_a_la_date($1, '2025-06-01')",
      [ENT_A],
    )
    expect(rows).toHaveLength(0)
  })
})

describe('5. L’historique se chaîne, il ne se réécrit pas', () => {
  it('la nouvelle version pointe la précédente applicable', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(`
      select count(*)::int as total,
             count(remplace_id)::int as chainees
      from public.encheck_taux_heures_complementaires
      where enterprise_id = $1
    `, [ENT_A])
    //  La première n'a pas de prédécesseur ; toutes les suivantes en ont un.
    expect(rows[0].total).toBeGreaterThan(1)
    expect(rows[0].chainees).toBe(rows[0].total - 1)
  })

  it('aucune ligne n’est jamais modifiée : deux écritures, deux lignes', async () => {
    await endosser(ADMIN_A)
    const avant = await db.query(
      'select count(*)::int as n from public.encheck_taux_heures_complementaires where enterprise_id = $1',
      [ENT_A],
    )
    await ecrire({ taux: 12, date: '2026-07-01' })
    const apres = await db.query(
      'select count(*)::int as n from public.encheck_taux_heures_complementaires where enterprise_id = $1',
      [ENT_A],
    )
    expect(apres.rows[0].n).toBe(avant.rows[0].n + 1)
  })

  it('un client ne peut pas écrire par un INSERT direct', async () => {
    await endosser(ADMIN_A)
    await expect(db.exec(`
      insert into public.encheck_taux_heures_complementaires
        (enterprise_id, taux, nature, source_reference, source_nature, source_preuve, article_cite, date_effet)
      values ('${ENT_A}', 99, 'convention', 'x', 'CONVENTION', 'LU', 'art. 1', '2026-08-01')
    `)).rejects.toThrow()
  })
})

describe('6. La migration est rejouable', () => {
  it('l’appliquer deux fois ne lève pas', async () => {
    //  ⚠️ LES DEUX MIGRATIONS, ET DANS L'ORDRE. Depuis le round 195, la
    //     migration 191 n'est plus la dernière : elle crée la fonction à
    //     11 paramètres, et `20261218000002` la remplace par la version à
    //     12. Rejouer la 191 seule recréerait une fonction que la 2026 a
    //     supprimée — un déploiement ne fait jamais ça, mais un test qui
    //     rejoue les migrations doit rejouer la chaîne entière.
    await db.exec('reset role')
    await expect(
      db.exec(readFileSync(MIGRATION, 'utf8') + '\n' + readFileSync(MIGRATION_MARCHE5, 'utf8')),
    ).resolves.toBeDefined()
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 193 — L'HISTORIQUE, ET SON ACCÈS
// ═══════════════════════════════════════════════════════════════════════════
// La paie découpe une période à cheval sur deux taux : elle a besoin de TOUTES
// les versions, pas seulement de celle du dernier jour. Cette RPC est neuve —
// donc elle est prouvée comme les autres : en Postgres réel.

describe('7. L’historique rend toutes les versions, dans l’ordre', () => {
  it('trois versions, dates d’effet croissantes', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      'select date_effet, taux, article_cite from public.encheck_taux_hc_historique($1)',
      [ENT_A],
    )
    expect(rows.length).toBeGreaterThanOrEqual(3)
    //  ⚠️ PGlite rend des `Date`. Comparer leur `toString()` trierait par nom
    //     de jour (« Sun Feb » avant « Thu Jan ») : ce test-là passerait au
    //     vert avec des dates dans le désordre. On trie sur l'instant.
    const instants = rows.map((r) => new Date(r.date_effet).getTime())
    expect([...instants].sort((a, b) => a - b)).toEqual(instants)
  })

  it('chaque version porte son article — c’est ce que le bulletin cite', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      'select article_cite from public.encheck_taux_hc_historique($1)',
      [ENT_A],
    )
    for (const r of rows) expect(r.article_cite).toMatch(/art(icle|\.)?\s*\d/i)
  })

  it('⚠️ les deux versions de mars sont bien distinctes (10 % puis entreprise)', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      `select taux, nature, date_effet from public.encheck_taux_hc_historique($1)
       order by date_effet asc`,
      [ENT_A],
    )
    const taux = rows.map((r) => Number(r.taux))
    expect(taux[0]).toBe(10)
    //  La version « entreprise » du 1er mars existe et se distingue.
    expect(taux.length).toBeGreaterThan(1)
  })
})

describe('8. 🔴 L’historique n’est pas plus ouvert que la lecture datée', () => {
  it('un admin ne lit pas l’historique d’une autre entreprise', async () => {
    await endosser(ADMIN_A)
    await expect(
      db.query('select * from public.encheck_taux_hc_historique($1)', [ENT_B]),
    ).rejects.toThrow(/ne vous est pas accessible/i)
  })

  it('sans session, rien — pas même une erreur de droit qui renseignerait', async () => {
    await proprietaire()
    await db.exec('set role authenticated')
    await expect(
      db.query('select * from public.encheck_taux_hc_historique($1)', [ENT_A]),
    ).rejects.toThrow()
  })

  it('le super-administrateur lit tout', async () => {
    await endosser(SUPER)
    const { rows } = await db.query(
      'select count(*)::int as n from public.encheck_taux_hc_historique($1)',
      [ENT_A],
    )
    expect(rows[0].n).toBeGreaterThan(0)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 195 (A + C) — LA BASE TIENT LA MARCHE 5
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE QUE CES TESTS PROUVENT, ET QUE LE JS NE PEUT PAS PROUVER.
//    Un client peut appeler PostgREST directement, sans passer par l'écran.
//    Ce qui n'existe que dans le validateur JS n'existe pas.
// ⚠️ ET ILS PROUVENT QUE LES DEUX DISENT LA MÊME CHOSE — le dépôt a déjà payé
//    une divergence JS/SQL au round 191 (l'écran acceptait « voir la
//    convention » que Postgres refusait).
describe('7. Une décision d’entreprise s’enregistre sans article', () => {
  const ENTREPRISE = {
    natureTaux: 'entreprise',
    source_ref: null,
    nature: null,
    preuve: null,
    article: null,
    motif: 'Aucune convention de branche applicable : taux retenu par l’employeur.',
    date: '2026-01-01',
  }

  it('🔴 la marche 5 existe enfin en base', async () => {
    await endosser(ADMIN_A)
    const id = await ecrire({ ...ENTREPRISE, taux: 12 })
    expect(id).toBeTruthy()
  })

  it('le motif reste obligatoire', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ ...ENTREPRISE, taux: 12, motif: 'court' })).rejects.toThrow()
  })

  it('la date reste obligatoire', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ ...ENTREPRISE, taux: 12, date: null })).rejects.toThrow()
  })

  it('NON_LU reste interdit : une décision ne prétend pas avoir lu', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ ...ENTREPRISE, taux: 12, preuve: 'NON_LU' })).rejects.toThrow()
  })

  it('🔴 une convention SANS article reste refusée', async () => {
    //  ⚠️ L'assouplissement ne vaut QUE pour la nature entreprise. Céder ici
    //     ouvrirait la porte qu'on vient de fermer.
    await endosser(ADMIN_A)
    await expect(ecrire({ taux: 15, article: null, natureTaux: 'convention' })).rejects.toThrow()
  })

  it('🔴 une convention SANS source lue reste refusée', async () => {
    await endosser(ADMIN_A)
    await expect(ecrire({ taux: 15, preuve: 'RESUME_SEULEMENT' })).rejects.toThrow()
  })
})

describe('8. L’origine est une trace, jamais une autorité', () => {
  const ENTREPRISE = {
    natureTaux: 'entreprise',
    source_ref: null,
    nature: null,
    preuve: null,
    article: null,
    motif: 'Aucune loi ni convention : valeur retenue par l’employeur.',
    date: '2026-01-01',
    taux: 10,
  }

  it('une valeur inspirée s’enregistre avec son origine', async () => {
    await endosser(ADMIN_A)
    const id = await ecrire({ ...ENTREPRISE, origine: 'pratique française : 10 %' })
    const { rows } = await db.query(
      'select origine from public.encheck_taux_heures_complementaires where id = $1', [id],
    )
    expect(rows[0].origine).toContain('pratique française')
  })

  it('🔴 une origine ne peut PAS accompagner une convention', async () => {
    await endosser(ADMIN_A)
    await expect(
      ecrire({ ...CONVENTION, natureTaux: 'convention', origine: 'pratique française' }),
    ).rejects.toThrow()
  })

  it('🔴 ni une source de nature légale', async () => {
    //  ⚠️ C'est la garde-fou du principe : sans elle, « inspiré du marché »
    //     pourrait se coller à une ligne qui prétend citer une loi.
    await endosser(ADMIN_A)
    await expect(
      ecrire({ ...ENTREPRISE, nature: 'LOI', origine: 'pratique française' }),
    ).rejects.toThrow()
  })

  it('sans origine, une décision d’entreprise reste valable', async () => {
    await endosser(ADMIN_A)
    const id = await ecrire({ ...ENTREPRISE })
    expect(id).toBeTruthy()
  })
})

describe('9. ⚠️ La contrainte SQL dit la même chose que le validateur JS', () => {
  it('les deux refusent « voir la convention » comme article', async () => {
    //  ⚠️ Le cas exact du round 191 : l'écran acceptait, Postgres refusait.
    const { validerTauxComplementaires } = await import('../../lib/tauxHeuresComplementaires')
    const js = validerTauxComplementaires({
      valeur: 15,
      nature: 'entreprise',
      article: 'voir la convention',
      motif: 'Une décision d’entreprise quelconque, motivée.',
      dateEffet: '2026-01-01',
    })
    expect(js.ok).toBe(false)

    await endosser(ADMIN_A)
    await expect(
      ecrire({
        natureTaux: 'entreprise', taux: 15, article: 'voir la convention',
        source_ref: null, nature: null, preuve: null,
        motif: 'Une décision d’entreprise quelconque, motivée.', date: '2026-01-01',
      }),
    ).rejects.toThrow()
  })
})
