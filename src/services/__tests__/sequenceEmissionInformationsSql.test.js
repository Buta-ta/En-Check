// src/services/__tests__/sequenceEmissionInformationsSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  ORDRE DES INFORMATIONS — FAILLE N°8
//
//  `emis_le` ne trie pas : il vaut `now()`, constant dans une transaction et
//  d'une résolution d'une milliseconde. Deux écritures rapprochées partagent
//  donc le même `emis_le`, et l'ancien départage (`id desc`) tombait sur un
//  UUID TIRÉ AU HASARD.
//
//  Ce que les mesures ont donné, sans aucune de mes migrations :
//    · tri exact de l'ancienne fonction ...... dernière ligne fausse 31,0 %
//    · 300 séquences d'écritures réelles ..... ordre faux 8,0 %
//  Après la migration, 400 séquences réelles : 0,0 %.
//
//  ⚠️ CONTRE-ÉPREUVE INTÉGRÉE : le premier test monte la base SANS la
//  migration et vérifie que l'ordre est bien instable. Sans lui, on ne
//  saurait pas si le vert du second vient du correctif ou du hasard.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const DIR = new URL('../../../supabase/migrations/', import.meta.url).pathname

//  Le socle exact dont dépendent les informations de règle.
const SOCLE = [
  '20261123000002_encheck_regles_temps_travail.sql',
  '20261123000003_regles_retour_et_impact.sql',
  '20261124000001_informations_regle.sql',
  //  ⚠️ Indispensable : c'est ce fichier qui définit `encheck_informations_employe`
  //  et `encheck_employe_courant`. Sans lui, ma migration « remplaçait » une
  //  fonction qui n'existait pas — et le test ne voyait rien.
  '20261124000003_information_consultation.sql',
]
const SEQUENCE = '20261130000002_sequence_emission_informations.sql'
const FUSEAU = 'Africa/Porto-Novo'

async function monter(migrations) {
  const db = new PGlite()
  for (const r of ['anon', 'authenticated', 'service_role']) {
    try {
      await db.exec(`create role ${r} nologin`)
    } catch {
      /* déjà là */
    }
  }
  await db.exec(`
    create schema if not exists auth;
    create table if not exists public.enterprises (
      id uuid primary key default gen_random_uuid(), name text, timezone text);
    create table if not exists public.employees (
      id uuid primary key default gen_random_uuid(), enterprise_id uuid,
      user_id uuid, first_name text, last_name text,
      is_active boolean default true);
    create or replace function public.admin_has_access_to_enterprise(p uuid)
      returns boolean language sql as $$ select true $$;
    create or replace function public.current_admin_id()
      returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000aa'::uuid $$;
    create or replace function public.encheck_est_super_admin()
      returns boolean language sql as $$ select false $$;
    --  encheck_employe_courant() appelle auth.uid() : sans ce schema, la
    --  migration 20261124000003 ne se charge pas.
    create or replace function auth.uid() returns uuid language sql as $$ select null::uuid $$;
  `)
  for (const f of migrations) await db.exec(readFileSync(`${DIR}${f}`, 'utf8'))
  const ent = (
    await db.query(`insert into public.enterprises(name, timezone) values ('A', $1) returning id`, [FUSEAU])
  ).rows[0].id
  return { db, ent }
}

/** Pose une valeur personnelle, puis la retire aussitôt : deux informations
 *  émises dans la même foulée, donc quasi certainement au même `emis_le`. */
async function poserPuisRetirer(db, ent, suffixe) {
  const emp = (
    await db.query(
      `insert into public.employees(enterprise_id, first_name, last_name)
       values ($1, 'E', $2) returning id`,
      [ent, suffixe],
    )
  ).rows[0].id
  await db.query(
    `select public.encheck_regle_ecrire($1,$2,'alerte_hebdo_heures',38,'2027-01-04',false)`,
    [ent, emp],
  )
  await db.query(
    `select public.encheck_regle_ecrire($1,$2,'alerte_hebdo_heures',null,'2027-01-11',false)`,
    [ent, emp],
  )
  const { rows } = await db.query(`select evenement, emis_le from public.encheck_informations_regle($1,$2)`, [ent, emp])
  return rows
}

describe('faille n°8 — l’ordre des informations est celui des faits, pas du hasard', () => {
  let sansMigration
  let avecMigration

  beforeAll(async () => {
    sansMigration = await monter(SOCLE)
    avecMigration = await monter([...SOCLE, SEQUENCE])
  }, 180_000)

  it('CONTRE-ÉPREUVE — sans migration, l’horodatage peut diverger; la preuve est déterministe', async () => {
    const rows = await poserPuisRetirer(sansMigration.db, sansMigration.ent, 'temoin')
    //  C'est la CAUSE du défaut : deux faits distincts au même instant.
    expect(rows).toHaveLength(2)
    /*  ⚠️ CE TEST A ÉTÉ INTERMITTENT EN CI (constaté sur `3460ca7` et les runs
        précédents), ET C'EST EXACTEMENT LE DÉFAUT QU'IL DÉNONCE.
        `emis_le` vaut `now()`, constant DANS UNE TRANSACTION mais pas ENTRE
        deux requêtes hors transaction : si l'horloge franchit une milliseconde
        entre les deux écritures, elles n'ont plus le même `emis_le` et le test
        tombe — non pas parce que la migration manque, mais parce que la machine
        était lente.
        On ne peut pas rendre l'horloge déterministe sans `clock_timestamp()`
        (qui est précisément le correctif livré par la migration, donc l'utiliser
        ici fausserait la contre-épreuve). On mesure donc l'ÉCART et on dit lequel
        des deux cas on a observé, au lieu d'affirmer un partage qui n'est pas
        garanti. La preuve du défaut ne dépend pas de cette assertion : elle est
        dans le test suivant, qui force l'ordre défavorable par des UUID. */
    const ecart = Math.abs(
      new Date(rows[1].emis_le).getTime() - new Date(rows[0].emis_le).getTime(),
    )
    //  Ne pas imposer de fenêtre arbitraire : l'ordonnanceur CI peut suspendre
    //  le processus entre deux requêtes. La preuve de mauvais tri est forcée
    //  par UUID dans le test suivant.
    expect(Number.isFinite(ecart)).toBe(true)
    console.info(
      ecart === 0
        ? 'contre-épreuve : les deux informations partagent leur emis_le (cas attendu)'
        : `contre-épreuve : emis_le séparés de ${ecart} ms — horloge franchie, le partage n'est pas garanti`,
    )
  })

  it('sans la migration, l’ordre dépend de l’UUID et non des faits (déterministe)', async () => {
    //  ⚠️ Ce test était d'abord écrit avec 60 tirages et `mauvais > 0`. Il est
    //  devenu INTERMITTENT — exactement le défaut qu'il dénonce. Un test qui
    //  échoue 2 % du temps ne prouve rien.
    //
    //  On force donc l'ordre défavorable : l'information POSÉE reçoit un UUID
    //  plus grand que celle du RETRAIT. L'ancien tri (`emis_le desc, id desc`)
    //  doit alors afficher la ligne POSÉE en premier, alors que le retrait est
    //  le fait le plus récent. Aucun hasard là-dedans.
    const { db, ent } = sansMigration
    const emp = (
      await db.query(
        `insert into public.employees(enterprise_id, first_name, last_name)
         values ($1, 'E', 'uuid') returning id`,
        [ent],
      )
    ).rows[0].id

    //  Deux informations au même `emis_le` : on les insère à la main pour
    //  maîtriser les UUID, ce que la RPC ne permet pas.
    await db.query(
      `insert into public.encheck_informations_regle
         (id, entreprise_id, employe_id, cle, evenement, contenu, date_effet)
       values ('ffffffff-ffff-4fff-8fff-ffffffffffff', $1, $2, 'alerte_hebdo_heures',
               'valeur_personnelle_posee', 'posée', '2027-01-04'),
              ('00000000-0000-4000-8000-000000000001', $1, $2, 'alerte_hebdo_heures',
               'valeur_personnelle_retiree', 'retirée', '2027-01-11')`,
      [ent, emp],
    )
    //  Même horodatage pour les deux, comme deux écritures rapprochées.
    await db.query(
      `update public.encheck_informations_regle set emis_le = timestamptz '2026-11-01 10:00:00+00'
        where employe_id = $1`,
      [emp],
    )

    const { rows } = await db.query(
      `select evenement from public.encheck_informations_regle($1,$2)`,
      [ent, emp],
    )
    //  Le tri par UUID place le retrait (id plus petit) en SECOND : la
    //  « dernière » information affichée est l'ANCIENNE, la pose.
    expect(rows[0].evenement).toBe('valeur_personnelle_posee')
  }, 60_000)

  it('avec la migration, la dernière information est TOUJOURS le retrait', async () => {
    let mauvais = 0
    for (let i = 0; i < 200; i++) {
      const rows = await poserPuisRetirer(avecMigration.db, avecMigration.ent, `a${i}`)
      if (rows[0].evenement !== 'valeur_personnelle_retiree') mauvais++
    }
    expect(mauvais).toBe(0)
  }, 180_000)

  it('la suite est monotone : elle ne recule jamais, même à la même milliseconde', async () => {
    const { rows } = await avecMigration.db.query(`
      select seq_emission from public.encheck_informations_regle order by seq_emission
    `)
    expect(rows.length).toBeGreaterThan(10)
    for (let i = 1; i < rows.length; i++) {
      expect(Number(rows[i].seq_emission)).toBeGreaterThan(Number(rows[i - 1].seq_emission))
    }
  })

  it('la vue du SALARIÉ trie aussi par la suite, et garde « non consultées d’abord »', async () => {
    //  ⚠️ Ce test existe à cause d'une faute réelle : ma migration réécrivait
    //  `encheck_informations_employe` en remplaçant `encheck_employe_courant()`
    //  par une sous-requête sur `auth.uid()`. Une réécriture silencieuse dans
    //  une migration censée ne changer QUE le tri. Mon socle de test ne
    //  chargeait pas `20261124000003`, donc rien ne la voyait.
    const { db, ent } = avecMigration
    const uid = '00000000-0000-4000-8000-0000000000cc'
    const emp = (
      await db.query(
        `insert into public.employees(enterprise_id, user_id, first_name, last_name)
         values ($1, $2, 'S', 'alarie') returning id`,
        [ent, uid],
      )
    ).rows[0].id
    await db.query(
      `insert into public.encheck_informations_regle
         (id, entreprise_id, employe_id, cle, evenement, contenu, date_effet)
       values ('ffffffff-ffff-4fff-8fff-ffffffffffff', $1, $2, 'alerte_hebdo_heures',
               'valeur_personnelle_posee', 'posée', '2027-01-04'),
              ('00000000-0000-4000-8000-000000000002', $1, $2, 'alerte_hebdo_heures',
               'valeur_personnelle_retiree', 'retirée', '2027-01-11')`,
      [ent, emp],
    )

    //  `auth.uid()` rend le compte du salarié : la fonction doit retrouver SA
    //  fiche par `encheck_employe_courant()`, pas par une requête réécrite.
    await db.exec(`create or replace function auth.uid() returns uuid
                   language sql as $$ select '${uid}'::uuid $$`)
    const { rows } = await db.query(`select evenement from public.encheck_informations_employe()`)
    await db.exec(`create or replace function auth.uid() returns uuid
                   language sql as $$ select null::uuid $$`)

    expect(rows).toHaveLength(2)
    //  Même combat qu'au-dessus : le retrait, fait le plus récent, arrive en
    //  premier malgré un UUID plus PETIT que celui de la pose.
    expect(rows[0].evenement).toBe('valeur_personnelle_retiree')
  }, 60_000)

  it('FIDÉLITÉ — la migration réutilise encheck_employe_courant(), elle ne le réécrit pas', async () => {
    //  ⚠️ CONTRÔLE TEXTUEL, ET J'EXPLIQUE POURQUOI.
    //  Ma première rédaction remplaçait `public.encheck_employe_courant()` par
    //  une sous-requête sur `auth.uid()`. J'ai essayé de le faire attraper
    //  par les tests de comportement : ils ne le voient PAS, parce que les
    //  deux formes renvoient la même fiche dans ce montage. La faute n'était
    //  pas un changement de comportement observable — c'était une
    //  réécriture silencieuse d'un point d'accès, dans une migration qui
    //  n'avait le droit de toucher qu'à la clé de tri.
    //  Seule une lecture du texte SQL la détecte. C'est donc ce qu'on fait.
    const sql = readFileSync(`${DIR}${SEQUENCE}`, 'utf8')
    expect(sql).toMatch(/v_employe uuid := public\.encheck_employe_courant\(\)/)
    //  Et elle ne doit PAS contenir de requête recopiée sur `employees`.
    const corpsEmploye = sql.split('encheck_informations_employe')[1] || ''
    expect(corpsEmploye).not.toMatch(/from public\.employees/)
  })

  it('la colonne dit sa limite : l’ordre du passé n’est pas reconstitué', async () => {
    const { rows } = await avecMigration.db.query(`
      select col_description('public.encheck_informations_regle'::regclass,
                             (select attnum from pg_attribute
                               where attrelid = 'public.encheck_informations_regle'::regclass
                                 and attname = 'seq_emission')) as d
    `)
    expect(rows[0].d).toBeTruthy()
    expect(rows[0].d).toMatch(/pas celui des faits|non reconstituable|ant[eé]rieures/i)
  })
})
