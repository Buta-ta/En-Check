// src/services/__tests__/gardeDateEffetValeurSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  GARDE SERVEUR — D1 (DATE D'EFFET) ET V2 (VALEUR BASSE)
//
//  Ces tests exécutent la VRAIE migration sur un Postgres (PGlite), avec les
//  quatre migrations dont dépend `encheck_regle_ecrire`. Les dépendances
//  externes (accès admin, super-admin) sont simulées : ce n'est pas leur
//  comportement qui est éprouvé ici, c'est la GARDE.
//
//  ⚠️ CE QUI ÉTAIT MESURÉ AVANT LA GARDE, sur la même base :
//    · `date_effet = '2020-01-01'` … ACCEPTÉE (antidatage de six ans) ;
//    · `valeur = 1` … ACCEPTÉE (un « 4 » au lieu de « 40 »).
//  Les deux sont désormais refusés. C'est tout l'objet du fichier.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const DIR = new URL('../../../supabase/migrations/', import.meta.url).pathname

const MIGRATIONS = [
  '20261123000002_encheck_regles_temps_travail.sql',
  '20261123000003_regles_retour_et_impact.sql',
  '20261124000001_informations_regle.sql',
  '20261124000002_activation_alerte_versionnee.sql',
  '20261128000002_garde_date_effet_et_valeur.sql', // ⬅️ la garde
]

let db
let entAvecFuseau
let entSansFuseau
const PASSE_LOINTAIN = '2020-01-01'

/*  « AUJOURD'HUI » SE LIT DANS LE FUSEAU DE L'ENTREPRISE
    ───────────────────────────────────────────────────────────────────────
    La garde SQL compare à `(now() at time zone '<fuseau>')::date`. Un test
    qui prend la date UTC ne dit pas la même chose : entre 23:00 et 00:00
    UTC, il est déjà demain à Porto-Novo (UTC+1). Le test échouait alors
    UNE HEURE PAR JOUR — mesuré le 08/12/2026 à 23:09 UTC, où la base
    répondait 2026-12-09 et le test attendait 2026-12-08. */
const FUSEAU = 'Africa/Porto-Novo'
function aujourdHuiDans(fuseau, decalageJours = 0) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(Date.now() + decalageJours * 86400000))
}
const AUJOURDHUI = aujourdHuiDans(FUSEAU)
/** Le même jour, décalé de n jours, toujours lu dans le fuseau. */
const jourDansFuseau = (decalageJours = 0) => aujourdHuiDans(FUSEAU, decalageJours)

beforeAll(async () => {
  db = new PGlite()
  for (const r of ['anon', 'authenticated', 'service_role']) {
    try { await db.exec(`create role ${r} nologin`) } catch { /* déjà là */ }
  }
  //  Socle minimal : les tables que les migrations touchent, et les deux
  //  fonctions d'accès simulées.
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
      returns uuid language sql as $$ select gen_random_uuid() $$;
    create or replace function public.encheck_est_super_admin()
      returns boolean language sql as $$ select false $$;
  `)
  for (const f of MIGRATIONS) {
    await db.exec(readFileSync(`${DIR}${f}`, 'utf8'))
  }
  entAvecFuseau = (await db.query(
    `insert into public.enterprises(name, timezone) values ('A', '${FUSEAU}') returning id`,
  )).rows[0].id
  entSansFuseau = (await db.query(
    `insert into public.enterprises(name, timezone) values ('B', null) returning id`,
  )).rows[0].id
})

/** Écrit une règle ; rend {ok:true} ou {ok:false, message}. */
async function ecrire({ entreprise, cle = 'alerte_hebdo_heures', valeur = 40, date = AUJOURDHUI, employe = null }) {
  try {
    await db.query(
      `select public.encheck_regle_ecrire($1::uuid, $2::uuid, $3::text, $4::numeric, $5::date, false)`,
      [entreprise, employe, cle, valeur, date],
    )
    return { ok: true }
  } catch (e) {
    return { ok: false, message: String(e.message) }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  D1 — LA DATE D'EFFET
// ═══════════════════════════════════════════════════════════════════════════
describe('D1 — une date d’effet antérieure à aujourd’hui est refusée', () => {
  it('2020-01-01 : REFUSÉE — c’était le trou mesuré', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, date: PASSE_LOINTAIN })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/anterieure a aujourd/)
  })

  it('le refus NOMME la date, le jour courant et le fuseau', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, date: '2019-06-15' })
    expect(r.ok).toBe(false)
    expect(r.message).toContain('2019-06-15')
    expect(r.message).toContain(AUJOURDHUI)
    expect(r.message).toContain(FUSEAU)
  })

  it('aujourd’hui : ACCEPTÉE', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, date: AUJOURDHUI })
    expect(r.ok).toBe(true)
  })

  it('demain : ACCEPTÉE — la garde ne refuse que le passé', async () => {
    const demain = jourDansFuseau(1)
    const r = await ecrire({ entreprise: entAvecFuseau, date: demain })
    expect(r.ok).toBe(true)
  })
})

describe('D1 — aucun repli silencieux sur le fuseau', () => {
  it('entreprise sans fuseau : ÉCRITURE REFUSÉE', async () => {
    const r = await ecrire({ entreprise: entSansFuseau, date: AUJOURDHUI })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/fuseau de l.entreprise est absent/)
  })

  it('le refus ne dépend pas de la date : même aujourd’hui est refusé', async () => {
    //  ⚠️ C'est le point : sans fuseau, AUCUNE écriture ne passe. Ce n'est pas
    //  un repli sur UTC ou sur Africa/Porto-Novo, c'est un refus.
    const r1 = await ecrire({ entreprise: entSansFuseau, date: AUJOURDHUI })
    const r2 = await ecrire({ entreprise: entSansFuseau, date: '2030-01-01' })
    expect(r1.ok).toBe(false)
    expect(r2.ok).toBe(false)
  })
})

describe('D1 — « aujourd’hui » se lit dans le fuseau de l’ENTREPRISE', () => {
  it('un fuseau inconnu est refusé, avec son nom', async () => {
    const ent = (await db.query(
      `insert into public.enterprises(name, timezone) values ('C', 'Zone/Inexistante') returning id`,
    )).rows[0].id
    const r = await ecrire({ entreprise: ent, date: AUJOURDHUI })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/inconnu/)
    expect(r.message).toContain('Zone/Inexistante')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  V2 — LE PLANCHER DE VALEUR
// ═══════════════════════════════════════════════════════════════════════════
describe('V2 — un seuil d’heures sous 1 h est refusé', () => {
  it('0,5 h : REFUSÉE', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, valeur: 0.5 })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/seuil trop bas/)
  })

  it('1 h : ACCEPTÉE — le plancher est inclusif', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, valeur: 1 })
    expect(r.ok).toBe(true)
  })

  it('0 h et valeur négative : REFUSÉES par la règle d’origine, inchangée', async () => {
    expect((await ecrire({ entreprise: entAvecFuseau, valeur: 0 })).ok).toBe(false)
    expect((await ecrire({ entreprise: entAvecFuseau, valeur: -5 })).ok).toBe(false)
  })

  it('168 h : ACCEPTÉE ; 169 h : REFUSÉE — plafond d’origine, inchangé', async () => {
    expect((await ecrire({ entreprise: entAvecFuseau, valeur: 168 })).ok).toBe(true)
    const r = await ecrire({ entreprise: entAvecFuseau, valeur: 169 })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/168 h au plus/)
  })

  it('l’ACTIVATION garde sa règle propre : 0 est légitime', async () => {
    //  ⚠️ V2 ne doit pas casser l'activation, où 0 signifie « désactivée ».
    const r = await ecrire({ entreprise: entAvecFuseau, cle: 'alerte_hebdo_activee', valeur: 0 })
    expect(r.ok).toBe(true)
  })

  it('l’activation refuse toujours autre chose que 0 ou 1', async () => {
    const r = await ecrire({ entreprise: entAvecFuseau, cle: 'alerte_hebdo_activee', valeur: 2 })
    expect(r.ok).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  CE QUE LA GARDE NE FAIT PAS — écrit ici pour ne pas le croire
// ═══════════════════════════════════════════════════════════════════════════
describe('Limite connue — la garde ne garantit PAS la convention des 04:00', () => {
  it('le lundi COURANT envoyé un lundi à 09:00 est ACCEPTÉ', async () => {
    //  ⚠️ La RPC ne calcule pas la date d'effet : elle reçoit celle qu'on lui
    //  donne. La règle B0-a (côté écran) dirait « lundi suivant ». Le serveur
    //  dit « oui ». C'est une limite ASSUMÉE, pas un oubli.
    const r = await ecrire({ entreprise: entAvecFuseau, date: AUJOURDHUI })
    expect(r.ok).toBe(true)
  })

  it('aucune fonction SQL ne vérifie qu’une date d’effet est un lundi', async () => {
    //  Un mercredi est accepté. Le caractère « lundi » est une propriété de
    //  `dateEffetAuLundi`, côté client — pas de la base.
    let mercredi = new Date()
    while (new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU, weekday: 'short' }).format(mercredi) !== 'Wed') {
      mercredi = new Date(mercredi.getTime() + 86400000)
    }
    const r = await ecrire({ entreprise: entAvecFuseau, date: jourDansFuseau((mercredi - new Date()) / 86400000) })
    expect(r.ok).toBe(true)
  })
})
