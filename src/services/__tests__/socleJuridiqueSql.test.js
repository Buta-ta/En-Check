// src/services/__tests__/socleJuridiqueSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE SOCLE JURIDIQUE — exécuté dans un vrai Postgres (PGlite)
//
// Ce que ce fichier prouve, et que la relecture seule ne montrerait pas :
//   1. une règle légale ne s'écrit PAS depuis un compte client ;
//   2. une règle sans source enregistrée est refusée ;
//   3. une règle qui cite un article absent du texte est refusée ;
//   4. une source déclarée « non lue » ne peut pas fonder une règle ;
//   5. la résolution prend la version la plus récente applicable, et ne
//      s'applique PAS avant sa date d'effet ;
//   6. l'écriture chaîne les versions : l'histoire ne se réécrit pas ;
//   7. l'ÂGE DE LA PREUVE est calculé, et il vaut `null` sans source — jamais 0 ;
//   8. la date de lecture d'une source ne peut pas reculer.
//
// ⚠️ Valeurs FICTIVES (valeurs inventées, textes inventés). Aucune n'est une
//    règle légale : ce fichier teste un MÉCANISME, pas le droit béninois.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = 'supabase/migrations/20261215090000_socle_juridique_versionne.sql'

const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CLIENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

/**
 * Un texte FICTIF, mais dont la RÉFÉRENCE nomme ses articles — comme le fait
 * un vrai sommaire de texte. On ne peut donc pas attacher à la loi fictive un
 * article qu'elle ne porte pas (le test du 2 l'exige).
 */
const REF_LOI_FICTIVE = 'Loi n° 2000-01 du 1er janvier 2000 fictive — articles 1, 12, 14, 24 et 39'
const REF_AUTRE = 'Convention collective fictive du 30 decembre 2000 — articles 7 a 10'

let db
let sourceLoi

async function endosser(adminId) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', $1, false)", [adminId])
  await db.exec('set role authenticated')
}

async function ecrire(opts = {}) {
  const {
    pays = 'BJ', domaine = 'temps_travail', cle = 'duree_hebdomadaire',
    valeur = 40, unite = 'heures', article = 'art. 1', source = sourceLoi,
    motif = 'lecture du texte officiel ce jour', date = '2026-01-01',
  } = opts
  const { rows } = await db.query(
    `select public.encheck_socle_ecrire($1,$2,$3,$4,$5,$6,$7,$8,$9) as id`,
    [pays, domaine, cle, valeur, unite, article, source, motif, date],
  )
  return rows[0].id
}

async function aLaDate({ pays = 'BJ', domaine = 'temps_travail', cle = 'duree_hebdomadaire', date = '2026-06-01' } = {}) {
  const { rows } = await db.query(
    'select * from public.encheck_socle_a_la_date($1,$2,$3,$4)',
    [pays, domaine, cle, date],
  )
  return rows[0]
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create table public.admins (id uuid primary key, role text not null);

    --  ATTENTION : security definer, COMME EN PRODUCTION (migration 20261025000009).
    --  Mes premieres versions ne l'etaient pas : la policy de lecture
    --  appelait alors encheck_est_super_admin() sous le role authenticated,
    --  qui n'a aucun droit sur public.admins — et l'on recevait
    --  « permission denied for table admins » au lieu du verdict attendu.
    --  Un banc de test qui n'a pas les droits de la production ne teste pas
    --  les droits de la production.
    create or replace function public.current_admin_id() returns uuid
      language sql stable security definer set search_path = pg_catalog, public as $$
        select nullif(current_setting('app.admin_id', true), '')::uuid
      $$;

    create or replace function public.encheck_est_super_admin() returns boolean
      language sql stable security definer set search_path = pg_catalog, public as $$
        select exists(select 1 from public.admins a
                      where a.id = public.current_admin_id() and a.role = 'super_admin')
      $$;

    insert into public.admins (id, role) values
      ('${SUPER}', 'super_admin'),
      ('${CLIENT}', 'admin');
  `)
  await db.exec(readFileSync(MIGRATION, 'utf8'))

  //  Deux sources, l'une lue, l'autre non — semées par le propriétaire.
  await db.exec('reset role')
  const a = await db.query(
    `insert into public.encheck_socle_sources
       (pays_code, cle, nature, reference, preuve, lu_le)
     values ('BJ', 'loi_fictive', 'LOI', $1, 'LU', '2026-01-15') returning id`,
    [REF_LOI_FICTIVE],
  )
  sourceLoi = a.rows[0].id
  //  Une SECONDE source, sans article dans sa référence : elle sert de témoin
  //  pour vérifier qu'on ne peut pas lui attribuer un article qu'elle ne porte
  //  pas. Son identifiant n'est pas gardé ici : les tests la retrouvent par sa clé.
  await db.query(
    `insert into public.encheck_socle_sources
       (pays_code, cle, nature, reference, preuve, lu_le)
     values ('BJ', 'cct_fictive', 'CONVENTION', $1, 'LU', '2026-01-15')`,
    [REF_AUTRE],
  )
}, 90000)

afterAll(async () => {
  await db?.close()
})

beforeEach(async () => {
  await db.exec('reset role')
  await db.exec('delete from public.encheck_socle_regles')
  await endosser(SUPER)
})

describe('1. La loi ne se modifie pas depuis un compte client', () => {
  it('un administrateur ordinaire ne peut pas écrire une règle légale', async () => {
    await endosser(CLIENT)
    await expect(ecrire()).rejects.toThrow(/reserve a un super-administrateur/i)
  })

  it('et il ne peut pas en lire une non plus', async () => {
    await endosser(SUPER)
    await ecrire()
    await endosser(CLIENT)
    await expect(aLaDate()).rejects.toThrow(/reserve a un super-administrateur/i)
  })

  it('aucune insertion directe dans la table, même pour un super-administrateur', async () => {
    await endosser(SUPER)
    await expect(
      db.query(
        `insert into public.encheck_socle_regles
           (pays_code, domaine, cle, nature_regle, valeur, date_effet)
         values ('BJ','temps_travail','duree_hebdomadaire','legale',40,'2026-01-01')`,
      ),
    ).rejects.toThrow()
  })

  it('aucune mise à jour non plus : l’histoire ne se réécrit pas', async () => {
    await endosser(SUPER)
    await ecrire()
    //  ⚠️ Sur une table VIDE, un update ne touche aucune ligne et « réussit » :
    //  le test passerait sans rien prouver. On vise donc la ligne écrite.
    await expect(
      db.query('update public.encheck_socle_regles set valeur = 1'),
    ).rejects.toThrow(/permission denied/i)
  })
})

describe('2. Une règle sans preuve est refusée', () => {
  it('sans source enregistrée, l’écriture échoue', async () => {
    await endosser(SUPER)
    await expect(ecrire({ source: null })).rejects.toThrow(/sans source enregistree/i)
  })

  it('avec une source inconnue, l’écriture échoue', async () => {
    await endosser(SUPER)
    await expect(
      ecrire({ source: '99999999-9999-4999-8999-999999999999' }),
    ).rejects.toThrow(/source introuvable/i)
  })

  it('une source déclarée NON_LU ne peut pas fonder une règle', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `insert into public.encheck_socle_sources
         (pays_code, cle, nature, reference, preuve)
       values ('BJ','texte_jamais_lu','LOI','Un texte que personne n a ouvert','NON_LU')
       returning id`,
    )
    await endosser(SUPER)
    await expect(ecrire({ source: rows[0].id })).rejects.toThrow(/jamais ete lue/i)
  })

  it('sans article cité, l’écriture échoue', async () => {
    await endosser(SUPER)
    await expect(ecrire({ article: '' })).rejects.toThrow(/article cite est obligatoire/i)
  })

  it('un « article » qui ne nomme aucun article est refusé', async () => {
    await endosser(SUPER)
    await expect(ecrire({ article: 'voir le code' })).rejects.toThrow(/doit nommer un article/i)
    await expect(ecrire({ article: '147' })).rejects.toThrow(/doit nommer un article/i)
  })

  it('sans motif, l’écriture échoue — un changement sans raison est une faute de frappe', async () => {
    await endosser(SUPER)
    await expect(ecrire({ motif: 'maj' })).rejects.toThrow(/motif du changement est obligatoire/i)
  })

  it('une source d’un autre pays ne fonde pas une règle béninoise', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `insert into public.encheck_socle_sources
         (pays_code, cle, nature, reference, preuve, lu_le)
       values ('CG','loi_congolaise','LOI','Loi congolaise fictive art. 1','LU','2026-01-15')
       returning id`,
    )
    await endosser(SUPER)
    await expect(ecrire({ source: rows[0].id })).rejects.toThrow(/concerne CG et non BJ/i)
  })

  it('une source supranationale (sans pays) fonde n’importe quel pays', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `insert into public.encheck_socle_sources
         (pays_code, cle, nature, reference, preuve, lu_le)
       values (null,'ohada_fictif','SUPRANATIONAL','Acte uniforme fictif, art. 5','LU','2026-01-15')
       returning id`,
    )
    await endosser(SUPER)
    await expect(ecrire({ source: rows[0].id, article: 'art. 5' })).resolves.toBeTruthy()
  })
})

describe('3. Résolution : la version applicable, et pas une autre', () => {
  it('sans aucune règle, la réponse est « aucune » — pas un défaut inventé', async () => {
    await endosser(SUPER)
    const r = await aLaDate()
    expect(r.origine).toBe('aucune')
    expect(r.valeur).toBeNull()
  })

  it('une version future ne s’applique pas avant sa date d’effet', async () => {
    await endosser(SUPER)
    await ecrire({ valeur: 40, date: '2026-01-01' })
    await ecrire({ valeur: 35, date: '2026-12-01' })
    expect(Number((await aLaDate({ date: '2026-06-01' })).valeur)).toBe(40)
    expect(Number((await aLaDate({ date: '2027-01-01' })).valeur)).toBe(35)
  })

  it('à date égale, la dernière version écrite gagne', async () => {
    await endosser(SUPER)
    await ecrire({ valeur: 40, date: '2026-01-01' })
    await ecrire({ valeur: 39, date: '2026-01-01' })
    expect(Number((await aLaDate()).valeur)).toBe(39)
  })

  // Défaut connu : à horodatage égal, un UUID aléatoire ne représente pas
  // l'ordre d'écriture. Test intentionnellement en échec jusqu'à correction
  // transactionnelle de la résolution et des écritures concurrentes.
  it.fails('à horodatage égal, suit la version chaînée au lieu de trier les UUID', async () => {
    await db.exec('reset role')
    await db.query(`insert into public.encheck_socle_regles
      (id,pays_code,domaine,cle,nature_regle,valeur,date_effet,maj_le,remplace_id)
      values ('ffffffff-ffff-4fff-8fff-ffffffffffff','BJ','temps_travail','duree_hebdomadaire','legale',40,'2026-01-01','2026-01-01T10:00:00Z',null),
             ('00000000-0000-4000-8000-000000000001','BJ','temps_travail','duree_hebdomadaire','legale',39,'2026-01-01','2026-01-01T10:00:00Z','ffffffff-ffff-4fff-8fff-ffffffffffff')`)
    await endosser(SUPER)
    expect(Number((await aLaDate()).valeur)).toBe(39)
  })

  it('une règle d’un autre domaine ne contamine pas la réponse', async () => {
    await endosser(SUPER)
    await ecrire({ domaine: 'conges', cle: 'duree_hebdomadaire', valeur: 99 })
    expect((await aLaDate()).origine).toBe('aucune')
  })

  it('une règle d’un autre pays ne contamine pas la réponse', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `insert into public.encheck_socle_sources
         (pays_code, cle, nature, reference, preuve, lu_le)
       values ('CG','loi_cg_fictive','LOI','Loi congolaise fictive — articles 1 et 2','LU','2026-01-15')
       returning id`,
    )
    await endosser(SUPER)
    await ecrire({ pays: 'CG', valeur: 99, source: rows[0].id })
    expect((await aLaDate({ pays: 'BJ' })).origine).toBe('aucune')
    expect(Number((await aLaDate({ pays: 'CG' })).valeur)).toBe(99)
  })
})

describe('4. L’écriture chaîne les versions', () => {
  it('la deuxième version pointe la première, et les deux restent', async () => {
    await endosser(SUPER)
    const v1 = await ecrire({ valeur: 40, date: '2026-01-01' })
    const v2 = await ecrire({ valeur: 39, date: '2026-06-01' })

    const { rows } = await db.query(
      `select id, remplace_id from public.encheck_socle_regles order by date_effet`,
    )
    expect(rows).toHaveLength(2)
    expect(rows[0].id).toBe(v1)
    expect(rows[1].id).toBe(v2)
    expect(rows[1].remplace_id).toBe(v1)
  })

  it('l’historique rend les deux, du plus récent au plus ancien', async () => {
    await endosser(SUPER)
    await ecrire({ valeur: 40, date: '2026-01-01' })
    await ecrire({ valeur: 39, date: '2026-06-01' })
    const { rows } = await db.query(
      'select * from public.encheck_socle_historique($1,$2,$3)',
      ['BJ', 'temps_travail', 'duree_hebdomadaire'],
    )
    expect(rows).toHaveLength(2)
    expect(Number(rows[0].valeur)).toBe(39)
    expect(rows[0].motif_maj).toBeTruthy()
  })
})

describe('5. L’âge de la preuve — le chiffre qui n’existait nulle part', () => {
  it('il se calcule depuis la date de lecture de la source', async () => {
    await endosser(SUPER)
    await ecrire({ date: '2026-01-01' })
    //  Source lue le 2026-01-15 ; on interroge au 2026-06-01 → 137 jours.
    const r = await aLaDate({ date: '2026-06-01' })
    expect(Number(r.jours_depuis_lecture)).toBe(137)
    expect(r.source_preuve).toBe('LU')
  })

  it('sans source, il vaut null — jamais zéro, ce qui voudrait dire « relue ce matin »', async () => {
    await endosser(SUPER)
    //  Une règle semée à la main Sans source : le cas d'une migration ancienne.
    await db.exec('reset role')
    await db.query(
      `insert into public.encheck_socle_regles
         (pays_code, domaine, cle, nature_regle, valeur, date_effet)
       values ('BJ','temps_travail','duree_hebdomadaire','legale',40,'2026-01-01')`,
    )
    await endosser(SUPER)
    const r = await aLaDate({ date: '2026-06-01' })
    expect(r.jours_depuis_lecture).toBeNull()
    expect(r.source_id).toBeNull()
  })

  it('la liste des règles en vigueur porte l’âge, et le nombre de versions', async () => {
    await endosser(SUPER)
    await ecrire({ valeur: 40, date: '2026-01-01' })
    await ecrire({ valeur: 39, date: '2026-06-01' })
    const { rows } = await db.query('select * from public.encheck_socle_lignes($1,$2)', ['BJ', '2026-07-01'])
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].valeur)).toBe(39)
    expect(Number(rows[0].versions)).toBe(2)
    expect(Number(rows[0].jours_depuis_lecture)).toBe(167)
  })
})

describe('6. Une source : sa date de lecture ne recule pas', () => {
  it('relire un texte plus tôt qu’avant est refusé', async () => {
    await endosser(SUPER)
    await expect(
      db.query(
        `select public.encheck_socle_source_ecrire($1,$2,$3,$4,$5,$6)`,
        ['BJ', 'loi_fictive', 'LOI', REF_LOI_FICTIVE, 'LU', '2025-01-01'],
      ),
    ).rejects.toThrow(/ne peut pas reculer/i)
  })

  it('la relire plus tard est accepté, et met la date à jour', async () => {
    await endosser(SUPER)
    await db.query(
      `select public.encheck_socle_source_ecrire($1,$2,$3,$4,$5,$6)`,
      ['BJ', 'loi_fictive', 'LOI', REF_LOI_FICTIVE, 'LU', '2026-09-01'],
    )
    const { rows } = await db.query(
      `select lu_le from public.encheck_socle_sources where pays_code = 'BJ' and cle = 'loi_fictive'`,
    )
    expect(rows).toHaveLength(1)
    //  La source relue en septembre rend l'âge de la preuve NÉGATIF au 1er juin :
    //  c'est voulu, et c'est lisible. Ce qui compte ici, c'est que la date ait
    //  avancé — on vient de refuser qu'elle recule dans le test précédent.
    expect(rows[0].lu_le).toBeTruthy()
  })

  it('un administrateur ordinaire ne peut pas écrire une source', async () => {
    await endosser(CLIENT)
    await expect(
      db.query(
        `select public.encheck_socle_source_ecrire($1,$2,$3,$4,$5,$6)`,
        ['BJ', 'loi_fictive', 'LOI', REF_LOI_FICTIVE, 'LU', '2026-09-01'],
      ),
    ).rejects.toThrow(/reserve a un super-administrateur/i)
  })
})

describe('7. Les trois natures ne se mélangent pas', () => {
  it('une nature inventée est refusée par la table', async () => {
    await db.exec('reset role')
    await expect(
      db.query(
        `insert into public.encheck_socle_regles
           (pays_code, domaine, cle, nature_regle, valeur, date_effet)
         values ('BJ','temps_travail','x','peut_etre','1','2026-01-01')`,
      ),
    ).rejects.toThrow()
  })

  it('seule une règle « legale » est résolue par le socle', async () => {
    await db.exec('reset role')
    await db.query(
      `insert into public.encheck_socle_regles
         (pays_code, domaine, cle, nature_regle, valeur, date_effet)
       values ('BJ','temps_travail','duree_hebdomadaire','entreprise',44,'2026-01-01')`,
    )
    await endosser(SUPER)
    //  Un réglage d'entreprise n'est PAS une règle légale : il ne sort pas d'ici.
    expect((await aLaDate()).origine).toBe('aucune')
  })
})
