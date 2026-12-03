// src/services/__tests__/seuilsTauxChargeSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  FAILLE N°5 — LES 110 % / 70 % ÉTAIENT RÉGLABLES DE NOM
//
//  Le commentaire de `20261124000004` promettait : « ce qui change, c'est
//  qu'on peut désormais les régler ». Mesure faite : c'était faux.
//    · `encheck_seuil_borne` ne connaît que les deux clés de pause et
//      REFUSAIT ces clés avec « Réglage inconnu » ;
//    · aucune fonction d'écriture ne les acceptait ;
//    · aucun écran ne les montrait.
//
//  ⚠️ CONTRE-ÉPREUVE : le premier test monte la base SANS ma migration et
//  vérifie que le refus est bien là. C'est la preuve que le trou existait.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const DIR = new URL('../../../supabase/migrations/', import.meta.url).pathname

//  Le strict nécessaire : la table des réglages, ses index, et la fonction
//  de bornes telle qu'elle existait AVANT ce fichier.
const SOCLE_SQL = `
  create table if not exists public.encheck_reglages_pointage (
    id uuid primary key default gen_random_uuid(),
    enterprise_id uuid,
    cle text not null,
    valeur jsonb not null,
    commentaire text,
    maj_le timestamptz not null default now(),
    maj_par uuid
  );
  create unique index if not exists encheck_reglages_pointage_global_key
    on public.encheck_reglages_pointage (cle) where enterprise_id is null;
  create unique index if not exists encheck_reglages_pointage_entreprise_key
    on public.encheck_reglages_pointage (enterprise_id, cle) where enterprise_id is not null;

  --  Les valeurs d'usage semées par 20261124000004, mot pour mot.
  insert into public.encheck_reglages_pointage (cle, valeur, commentaire) values
    ('surcharge_pourcent', '110', 'surcharge'),
    ('sous_utilisation_pourcent', '70', 'sous-utilisation')
  on conflict (cle) where enterprise_id is null do nothing;
`
const BORNE_AVANT = `
  create or replace function public.encheck_seuil_borne(p_cle text, p_valeur numeric)
  returns integer language plpgsql immutable as $$
  begin
    if p_valeur is null or p_valeur <> p_valeur then
      raise exception 'Valeur manquante pour %', p_cle using errcode = '22023';
    end if;
    if p_valeur <> trunc(p_valeur) then
      raise exception 'La valeur de % doit être un nombre entier.', p_cle using errcode = '22023';
    end if;
    case p_cle
      when 'pause_tolerance_minutes' then
        if p_valeur < 0 or p_valeur > 240 then
          raise exception 'La tolérance doit être comprise entre 0 et 240 minutes.' using errcode = '22023';
        end if;
      when 'pause_duree_max_minutes' then
        if p_valeur < 15 or p_valeur > 600 then
          raise exception 'Le plafond doit être compris entre 15 et 600 minutes.' using errcode = '22023';
        end if;
      else
        raise exception 'Réglage inconnu : %', p_cle using errcode = '22023';
    end case;
    return p_valeur::int;
  end;
  $$;
`
const MIGRATION = '20261130000004_seuils_taux_charge_reglables.sql'

/** Le socle d'accès simulé : admin, auteur, journal. */
const ACCES_SQL = `
  create table if not exists public.admins (
    user_id uuid, first_name text, last_name text);
  insert into public.admins(user_id, first_name, last_name)
    values ('00000000-0000-0000-0000-0000000000aa', 'Awa', 'Diop');
  create or replace function public.encheck_auteur_actuel()
    returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000aa'::uuid $$;
  create or replace function public.encheck_est_admin_de(p_enterprise uuid)
    returns boolean language sql as $$ select true $$;
  create table if not exists public.encheck_journal_audit (
    id bigserial primary key, table_cible text, ligne_id uuid, enterprise_id uuid,
    employee_id uuid, motif text, action text, le timestamptz default now());
  create or replace function public.encheck_journal_tracer(
    p_table text, p_id uuid, p_enterprise uuid, p_employee uuid,
    p_motif text default null, p_action text default 'decision')
  returns void language sql as $$
    insert into public.encheck_journal_audit(table_cible, ligne_id, enterprise_id, employee_id, motif, action)
    values (p_table, p_id, p_enterprise, p_employee, p_motif, p_action)
  $$;
  create table if not exists public.enterprises (
    id uuid primary key default gen_random_uuid(), name text, timezone text);
`

async function monter({ avecMigration }) {
  const db = new PGlite()
  for (const r of ['anon', 'authenticated', 'service_role']) {
    try {
      await db.exec(`create role ${r} nologin`)
    } catch {
      /* déjà là */
    }
  }
  await db.exec(ACCES_SQL)
  await db.exec(SOCLE_SQL)
  await db.exec(BORNE_AVANT)
  if (avecMigration) await db.exec(readFileSync(`${DIR}${MIGRATION}`, 'utf8'))
  const ent = (await db.query(`insert into public.enterprises(name) values ('A') returning id`)).rows[0].id
  return { db, ent }
}

describe('faille n°5 — les bornes du taux de charge sont réellement réglables', () => {
  let avant
  let apres

  beforeAll(async () => {
    avant = await monter({ avecMigration: false })
    apres = await monter({ avecMigration: true })
  }, 120_000)

  it('CONTRE-ÉPREUVE — avant, ces deux clés étaient REFUSÉES : « Réglage inconnu »', async () => {
    for (const cle of ['surcharge_pourcent', 'sous_utilisation_pourcent']) {
      await expect(avant.db.query(`select public.encheck_seuil_borne($1, 110)`, [cle])).rejects.toThrow(
        /Réglage inconnu/,
      )
    }
  })

  it('après, les deux clés sont connues et bornées', async () => {
    for (const cle of ['surcharge_pourcent', 'sous_utilisation_pourcent']) {
      expect(Number((await apres.db.query(`select public.encheck_seuil_borne($1, 100)`, [cle])).rows[0]
        .encheck_seuil_borne)).toBe(100)
      //  Plancher 1 %, plafond 1000 %.
      await expect(apres.db.query(`select public.encheck_seuil_borne($1, 0)`, [cle])).rejects.toThrow(
        /entre 1 et 1000/,
      )
      await expect(apres.db.query(`select public.encheck_seuil_borne($1, 1001)`, [cle])).rejects.toThrow(
        /entre 1 et 1000/,
      )
    }
  })

  it('les bornes des PAUSES n’ont pas bougé : la reprise ne casse rien', async () => {
    const t = async (cle, v) =>
      Number((await apres.db.query(`select public.encheck_seuil_borne($1, $2)`, [cle, v])).rows[0]
        .encheck_seuil_borne)
    expect(await t('pause_tolerance_minutes', 0)).toBe(0)
    expect(await t('pause_tolerance_minutes', 240)).toBe(240)
    await expect(apres.db.query(`select public.encheck_seuil_borne('pause_tolerance_minutes', 241)`)).rejects.toThrow(
      /0 et 240/,
    )
    await expect(apres.db.query(`select public.encheck_seuil_borne('pause_duree_max_minutes', 14)`)).rejects.toThrow(
      /15 et 600/,
    )
  })

  it('une valeur non entière est refusée, comme pour les pauses', async () => {
    await expect(
      apres.db.query(`select public.encheck_seuil_borne('surcharge_pourcent', 110.5)`),
    ).rejects.toThrow(/nombre entier/)
  })

  it('l’écriture pose les deux valeurs, avec auteur et trace', async () => {
    const { db, ent } = await monter({ avecMigration: true })
    const { rows } = await db.query(`select public.encheck_seuil_charge_ecrire($1, 120, 60) as r`, [ent])
    const r = rows[0].r
    expect(r.ok).toBe(true)
    expect(r.surcharge_pourcent).toBe(120)
    expect(r.sous_utilisation_pourcent).toBe(60)
    expect(r.auteur).toBe('Awa Diop')

    //  Les deux réglages sont en base, au nom de l'entreprise.
    const pose = await db.query(
      `select cle, valeur #>> '{}' as v, maj_par from public.encheck_reglages_pointage
        where enterprise_id = $1 order by cle`,
      [ent],
    )
    expect(pose.rows).toHaveLength(2)
    expect(pose.rows.map((x) => `${x.cle}=${x.v}`)).toEqual([
      'sous_utilisation_pourcent=60',
      'surcharge_pourcent=120',
    ])
    expect(pose.rows.every((x) => x.maj_par)).toBe(true)

    //  Une trace par champ, pas une seule ligne pour deux réglages.
    const traces = await db.query(`select motif from public.encheck_journal_audit order by id`)
    expect(traces.rows).toHaveLength(2)
    expect(traces.rows[0].motif).toMatch(/surcharge_pourcent : 110 → 120/)
    expect(traces.rows[1].motif).toMatch(/sous_utilisation_pourcent : 70 → 60/)
  }, 60_000)

  it('sous-utilisation ≥ surcharge est REFUSÉ : on ne peut pas recevoir les deux messages', async () => {
    const { db, ent } = await monter({ avecMigration: true })
    await expect(db.query(`select public.encheck_seuil_charge_ecrire($1, 80, 80)`, [ent])).rejects.toThrow(
      /doit rester sous le seuil de surcharge/,
    )
    await expect(db.query(`select public.encheck_seuil_charge_ecrire($1, 50, 90)`, [ent])).rejects.toThrow(
      /doit rester sous le seuil de surcharge/,
    )
    //  Et rien n'a été écrit : les bornes passent AVANT l'écriture.
    const n = await db.query(`select count(*)::int as n from public.encheck_reglages_pointage where enterprise_id = $1`, [ent])
    expect(n.rows[0].n).toBe(0)
  }, 60_000)

  it('CE QUI NE CHANGE PAS — aucun réglage → les valeurs d’usage restent 110 et 70', async () => {
    const { db } = await monter({ avecMigration: true })
    const { rows } = await db.query(
      `select cle, valeur #>> '{}' as v from public.encheck_reglages_pointage
        where enterprise_id is null order by cle`,
    )
    expect(rows.map((x) => `${x.cle}=${x.v}`)).toEqual(['sous_utilisation_pourcent=70', 'surcharge_pourcent=110'])
  })

  it('le refus d’accès précède toute écriture', async () => {
    const { db, ent } = await monter({ avecMigration: true })
    //  `create or replace` interdirait de renommer le paramètre : on supprime.
    await db.exec(`drop function public.encheck_est_admin_de(uuid);
                   create function public.encheck_est_admin_de(p_enterprise uuid)
                   returns boolean language sql as $$ select false $$`)
    await expect(db.query(`select public.encheck_seuil_charge_ecrire($1, 120, 60)`, [ent])).rejects.toThrow(
      /Accès refusé/,
    )
  }, 60_000)
})
