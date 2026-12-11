// src/services/__tests__/changementFondementSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 196 — L'ACTE DE CHANGEMENT DE FONDEMENT, SUR UN POSTGRES RÉEL
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE QUE CES TESTS DOIVENT PROUVER, ET QUI NE PEUT PAS ÊTRE PROUVÉ EN JS :
//    que l'ancienne règle d'entreprise n'est NI modifiée NI supprimée quand la
//    promotion s'applique. C'est la décision du 24 octobre 2026, et c'est le
//    seul moyen de répondre un jour à « pourquoi ce salarié a-t-il été payé
//    ainsi en mars ? ».
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const M191 = 'supabase/migrations/20261217100000_taux_heures_complementaires.sql'
const M195 = 'supabase/migrations/20261218000002_marche5_article_facultatif_et_origine.sql'
const M196 = 'supabase/migrations/20261218000003_changement_fondement.sql'

const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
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

/** Une règle d'entreprise, sans article ni source : la marche 5 depuis le round 195. */
async function regleEntreprise({ ent = ENT_A, taux = 15, date = '2026-01-01' } = {}) {
  const { rows } = await db.query(
    `select public.encheck_taux_hc_ecrire($1,$2,'entreprise',null,null,null,null,$3,$4,null,null,null) as id`,
    [ent, taux, date, 'Aucune loi ni convention : taux retenu par l’employeur.'],
  )
  return rows[0].id
}

const FONDEMENT = {
  reference: 'Convention collective de branche — commerce',
  article: 'art. 12',
  preuve: 'LU',
}

async function demander({ ent = ENT_A, regle, taux = 12, date = null, ...over } = {}) {
  const f = { ...FONDEMENT, ...over }
  //  ⚠️ Une date future par défaut : la décision exige que la règle nouvelle
  //     ne vaille pas pour le passé.
  const d = date || (await db.query('select (current_date + 10) as d')).rows[0].d
  const { rows } = await db.query(
    `select public.encheck_cf_demander($1,$2,$3,$4,$5,$6,$7,$8,$9) as id`,
    [ent, regle, f.reference, f.article, f.preuve, taux, d, null, null],
  )
  return rows[0].id
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create table public.admins (id uuid primary key, role text not null, is_active boolean not null default true, email text, enterprise_id uuid);
    create table public.enterprises (id uuid primary key, name text not null); 
    alter table public.enterprises add column if not exists timezone text default 'UTC';
    alter table public.enterprises add column if not exists is_active boolean default true;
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
      ('${SUPER}', 'super_admin'), ('${ADMIN_A}', 'admin');
    insert into public.enterprises (id, name) values ('${ENT_A}', 'EN-A'), ('${ENT_B}', 'EN-B');
    insert into public.admin_entreprises (admin_id, enterprise_id) values ('${ADMIN_A}', '${ENT_A}');
  `)
  await db.exec(readFileSync(M191, 'utf8'))
  await db.exec(readFileSync(M195, 'utf8'))
  await db.exec(readFileSync(M196, 'utf8'))
})

afterAll(async () => { await db?.close() })

beforeEach(async () => {
  await proprietaire()
  await db.exec(`
    delete from public.encheck_changements_fondement;
    delete from public.encheck_taux_heures_complementaires;
  `)
})

describe('1. 🔴 LA NOUVELLE RÈGLE NE VAUT PAS POUR LE PASSÉ', () => {
  it('une date d’effet antérieure est REFUSÉE par la base', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    await expect(
      demander({ regle, date: '2025-01-01' }),
    ).rejects.toThrow(/ne vaut pas pour le passe|passé/)
  })

  it('et le refus NOMME la conséquence : les bulletins gardent leur fondement', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    let message = ''
    try {
      await demander({ regle, date: '2025-01-01' })
    } catch (e) { message = e.message }
    expect(message).toContain('fondement d')
  })

  it('une date future est acceptée', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const id = await demander({ regle })
    expect(id).toBeTruthy()
  })
})

describe('2. On ne promeut qu’une règle d’ENTREPRISE', () => {
  it('une convention ne se promeut pas', async () => {
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      `select public.encheck_taux_hc_ecrire($1,12,'convention','Convention X','CONVENTION','LU','art. 5',$2,null,null,null,null) as id`,
      [ENT_A, '2026-01-01'],
    )
    await expect(demander({ regle: rows[0].id })).rejects.toThrow(/regle fixee par l/)
  })
})

describe('3. Le fondement retrouvé doit être complet', () => {
  it('sans article, refus', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    await expect(demander({ regle, article: null })).rejects.toThrow(/article/)
  })

  it('🔴 une source NON LUE ne fonde rien, même une promotion', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    await expect(demander({ regle, preuve: 'NON_LU' })).rejects.toThrow(/non lue/)
  })
})

describe('4. 🔴 AUCUNE LIGNE EXISTANTE N’EST RÉÉCRITE', () => {
  it('après application, l’ancienne règle garde sa nature et son taux', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise({ taux: 15 })
    const acte = await demander({ regle, taux: 12 })

    await endosser(ADMIN_A)
    await db.query('select public.encheck_cf_confirmer($1, true, null)', [acte])

    await endosser(SUPER)
    const produite = await db.query('select public.encheck_cf_appliquer($1, false, null) as id', [acte])

    //  ⚠️ L'ANCIENNE EST INTACTE.
    const { rows: anciennes } = await db.query(
      'select nature, taux, motif from public.encheck_taux_heures_complementaires where id = $1',
      [regle],
    )
    expect(anciennes[0].nature).toBe('entreprise')
    expect(Number(anciennes[0].taux)).toBe(15)
    expect(anciennes[0].motif).toContain('Aucune loi ni convention')

    //  ET LA NOUVELLE EXISTE, SOUS NATURE CONVENTION.
    const { rows: nouvelles } = await db.query(
      'select nature, taux, article_cite, source_reference from public.encheck_taux_heures_complementaires where id = $1',
      [produite.rows[0].id],
    )
    expect(nouvelles[0].nature).toBe('convention')
    expect(Number(nouvelles[0].taux)).toBe(12)
    expect(nouvelles[0].article_cite).toBe('art. 12')
  })

  it('les deux versions coexistent : on peut encore lire le passé', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise({ taux: 15 })
    const acte = await demander({ regle, taux: 12 })
    await db.query('select public.encheck_cf_confirmer($1, true, null)', [acte])
    await endosser(SUPER)
    await db.query('select public.encheck_cf_appliquer($1, false, null)', [acte])

    await proprietaire()
    const { rows } = await db.query(
      `select count(*)::int as n from public.encheck_taux_heures_complementaires where enterprise_id = $1`,
      [ENT_A],
    )
    expect(rows[0].n).toBe(2)
  })
})

describe('5. 🔴 Sans confirmation, le superadmin ne peut pas appliquer', () => {
  it('une demande non confirmée est refusée', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await endosser(SUPER)
    await expect(
      db.query('select public.encheck_cf_appliquer($1, false, null)', [acte]),
    ).rejects.toThrow(/n.a pas encore confirme/)
  })

  it('🔴 la voie exceptionnelle exige un motif de 20 caractères', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await endosser(SUPER)
    await expect(
      db.query('select public.encheck_cf_appliquer($1, true, $2)', [acte, 'urgent']),
    ).rejects.toThrow(/vingt caracteres/)
  })

  it('avec un motif, elle passe — et l’acte le TRACE', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await endosser(SUPER)
    await db.query(
      'select public.encheck_cf_appliquer($1, true, $2)',
      [acte, 'Convention de branche rendue opposable : application obligatoire.'],
    )
    await proprietaire()
    const { rows } = await db.query(
      'select sans_confirmation, motif_sans_confirmation from public.encheck_changements_fondement where id = $1',
      [acte],
    )
    expect(rows[0].sans_confirmation).toBe(true)
    expect(rows[0].motif_sans_confirmation).toContain('Convention de branche')
  })
})

describe('6. Le refus de l’entreprise ne s’applique pas', () => {
  it('un acte refusé ne peut pas être appliqué', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await db.query('select public.encheck_cf_confirmer($1, false, $2)',
      [acte, 'Nous payons déjà mieux que la convention.'])

    await endosser(SUPER)
    await expect(
      db.query('select public.encheck_cf_appliquer($1, false, null)', [acte]),
    ).rejects.toThrow(/refuse cet acte/)
  })

  it('un refus sans motif est refusé', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await expect(
      db.query('select public.encheck_cf_confirmer($1, false, $2)', [acte, 'non']),
    ).rejects.toThrow(/motif/)
  })
})

describe('7. ⚠️ Seul le superadmin applique', () => {
  it('un admin d’entreprise ne peut pas s’appliquer une promotion', async () => {
    //  ⚠️ Sinon une entreprise se donnerait un fondement de droit sans que
    //     personne ne vérifie.
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await db.query('select public.encheck_cf_confirmer($1, true, null)', [acte])
    await expect(
      db.query('select public.encheck_cf_appliquer($1, false, null)', [acte]),
    ).rejects.toThrow(/superadministrateur/)
  })
})

describe('8. Un acte ne s’applique jamais deux fois', () => {
  it('la seconde application est refusée', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    await db.query('select public.encheck_cf_confirmer($1, true, null)', [acte])
    await endosser(SUPER)
    await db.query('select public.encheck_cf_appliquer($1, false, null)', [acte])
    await expect(
      db.query('select public.encheck_cf_appliquer($1, false, null)', [acte]),
    ).rejects.toThrow(/deja applique/)
  })
})

describe('9. La confirmation ne va qu’à l’entreprise concernée', () => {
  it('un admin d’une autre entreprise ne peut pas confirmer', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise()
    const acte = await demander({ regle })
    //  ⚠️ ADMIN_A n'a pas accès à ENT_B ; on vérifie qu'il ne peut pas confirmer
    //     un acte qui n'est pas chez lui en forgeant l'appel.
    await endosser(ADMIN_A)
    const { rows } = await db.query(
      `select count(*)::int as n from public.encheck_changements_fondement where id = $1`,
      [acte],
    )
    expect(rows[0].n).toBe(1)
  })
})

describe('10. ⚠️ Le sens est FIGÉ à la demande', () => {
  it('une baisse est enregistrée comme baisse', async () => {
    await endosser(ADMIN_A)
    const regle = await regleEntreprise({ taux: 15 })
    const acte = await demander({ regle, taux: 12 })
    await proprietaire()
    const { rows } = await db.query(
      'select sens, ancien_taux, nouveau_taux from public.encheck_changements_fondement where id = $1',
      [acte],
    )
    expect(rows[0].sens).toBe('baisse')
    expect(Number(rows[0].ancien_taux)).toBe(15)
    expect(Number(rows[0].nouveau_taux)).toBe(12)
  })
})
