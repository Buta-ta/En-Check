// src/services/__tests__/plafondSeuilsPaieSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  FAILLE N°4 — DEUX CLÉS D'HEURES N'AVAIENT AUCUNE BORNE
//
//  Mesuré avant correctif, sur la vraie fonction :
//    · `plafond_legal_heures = 1000` ............ ACCEPTÉE
//    · `declenchement_paie_hebdo_heures = 900` .. ACCEPTÉE
//
//  Le « plafond 168 h » ne couvrait donc que les deux seuils d'alerte.
//
//  ⚠️ CE FICHIER FIXE AUSSI CE QUI NE CHANGE PAS. Durcir le plancher de 1 h
//  ou rabaisser le plafond de 168 h n'a PAS été décidé ; les tests ci-dessous
//  l'interdisent, pour qu'aucune migration future ne le fasse en silence.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const DIR = new URL('../../../supabase/migrations/', import.meta.url).pathname

const SOCLE = [
  '20261123000002_encheck_regles_temps_travail.sql',
  '20261123000003_regles_retour_et_impact.sql',
  '20261124000001_informations_regle.sql',
  '20261124000002_activation_alerte_versionnee.sql',
  '20261128000002_garde_date_effet_et_valeur.sql', //  gardes D1 / V2
]
const PLAFOND = '20261130000003_plafond_seuils_paie.sql'
const FUSEAU = 'Africa/Porto-Novo'
/** « Aujourd'hui » tel que la BASE le lit : dans le fuseau de l'entreprise.
    Entre 23 h et minuit UTC, la date UTC est encore la veille à Porto-Novo
    (UTC+1) : la garde refusait alors la date « du jour » du test. */
function aujourdHuiDans(fuseau) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}
const AUJOURDHUI = aujourdHuiDans(FUSEAU)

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
      first_name text, last_name text, is_active boolean default true);
    create or replace function public.admin_has_access_to_enterprise(p uuid)
      returns boolean language sql as $$ select true $$;
    create or replace function public.current_admin_id()
      returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000aa'::uuid $$;
    create or replace function public.encheck_est_super_admin()
      returns boolean language sql as $$ select false $$;
  `)
  for (const f of migrations) await db.exec(readFileSync(`${DIR}${f}`, 'utf8'))
  const ent = (await db.query(`insert into public.enterprises(name, timezone) values ('A', $1) returning id`, [FUSEAU]))
    .rows[0].id
  return { db, ent }
}

/** Écrit une règle d'entreprise ; rend {ok, message}. */
async function ecrire(db, ent, cle, valeur) {
  try {
    await db.query(`select public.encheck_regle_ecrire($1::uuid, null, $2::text, $3::numeric, $4::date, false)`, [
      ent,
      cle,
      valeur,
      AUJOURDHUI,
    ])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: String(e.message) }
  }
}

describe('faille n°4 — les seuils hebdomadaires sont bornés, tous les quatre', () => {
  let avec
  let sans

  beforeAll(async () => {
    avec = await monter([...SOCLE, PLAFOND])
    sans = await monter(SOCLE)
  }, 180_000)

  it('CONTRE-ÉPREUVE — avant le correctif, 1000 h et 900 h passaient', async () => {
    expect((await ecrire(sans.db, sans.ent, 'plafond_legal_heures', 1000)).ok).toBe(true)
    expect((await ecrire(sans.db, sans.ent, 'declenchement_paie_hebdo_heures', 900)).ok).toBe(true)
  })

  it('après le correctif, `plafond_legal_heures` refuse au-delà de 168 h', async () => {
    const trop = await ecrire(avec.db, avec.ent, 'plafond_legal_heures', 169)
    expect(trop.ok).toBe(false)
    expect(trop.message).toMatch(/168 h au plus/)
    expect((await ecrire(avec.db, avec.ent, 'plafond_legal_heures', 168)).ok).toBe(true)
    expect((await ecrire(avec.db, avec.ent, 'plafond_legal_heures', 40)).ok).toBe(true)
  })

  it('après le correctif, `declenchement_paie_hebdo_heures` refuse au-delà de 168 h', async () => {
    const trop = await ecrire(avec.db, avec.ent, 'declenchement_paie_hebdo_heures', 900)
    expect(trop.ok).toBe(false)
    expect(trop.message).toMatch(/168 h au plus/)
    expect((await ecrire(avec.db, avec.ent, 'declenchement_paie_hebdo_heures', 40)).ok).toBe(true)
  })

  it('les deux seuils d’alerte gardent exactement la même borne', async () => {
    for (const cle of ['alerte_hebdo_heures', 'alerte_hebdo_niveau2_heures']) {
      expect((await ecrire(avec.db, avec.ent, cle, 168)).ok).toBe(true)
      const trop = await ecrire(avec.db, avec.ent, cle, 169)
      expect(trop.ok).toBe(false)
      expect(trop.message).toMatch(/168 h au plus/)
    }
  })

  it('le repos minimum garde SON plafond, 24 h, distinct des seuils hebdo', async () => {
    expect((await ecrire(avec.db, avec.ent, 'repos_minimum_heures', 24)).ok).toBe(true)
    const trop = await ecrire(avec.db, avec.ent, 'repos_minimum_heures', 25)
    expect(trop.ok).toBe(false)
    expect(trop.message).toMatch(/24 h au plus/)
  })

  it('CE QUI NE CHANGE PAS — le plancher d’1 h (V2) reste à 1 h', async () => {
    expect((await ecrire(avec.db, avec.ent, 'alerte_hebdo_heures', 1)).ok).toBe(true)
    const bas = await ecrire(avec.db, avec.ent, 'alerte_hebdo_heures', 0.5)
    expect(bas.ok).toBe(false)
    expect(bas.message).toMatch(/minimum est 1 h/)
  })

  it('CE QUI NE CHANGE PAS — le plafond d’alerte reste à 168 h, pas en dessous', async () => {
    //  Rabaisser ce plafond n'a pas été décidé : 160 h doit passer.
    expect((await ecrire(avec.db, avec.ent, 'alerte_hebdo_heures', 160)).ok).toBe(true)
  })

  it('CE QUI NE CHANGE PAS — l’activation garde 0/1, et zéro reste légitime', async () => {
    expect((await ecrire(avec.db, avec.ent, 'alerte_hebdo_activee', 0)).ok).toBe(true)
    expect((await ecrire(avec.db, avec.ent, 'alerte_hebdo_activee', 1)).ok).toBe(true)
    expect((await ecrire(avec.db, avec.ent, 'alerte_hebdo_activee', 2)).ok).toBe(false)
  })

  it('les gardes D1 restent intactes dans la nouvelle version de la fonction', async () => {
    const passe = await ecrire(avec.db, avec.ent, 'alerte_hebdo_heures', 40)
    expect(passe.ok).toBe(true)
    //  Une date d'effet passée est toujours refusée par la version corrigée.
    try {
      await avec.db.query(
        `select public.encheck_regle_ecrire($1::uuid, null, 'alerte_hebdo_heures', 40, '2020-01-01', false)`,
        [avec.ent],
      )
      throw new Error('une date passée aurait dû être refusée')
    } catch (e) {
      expect(String(e.message)).toMatch(/anterieure a aujourd/)
    }
  })
})
