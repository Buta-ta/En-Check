// src/services/__tests__/feriesParPays.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🌍 CHAQUE ENTREPRISE NE CHÔME QUE LES FÊTES DE SON PAYS
//
// DÉCISION DU FONDATEUR (24/10/2026) : « toute entreprise est censée se gérer
// selon sa localisation géographique, et donc les jours fériés, les mesures
// fiscales etc. Les entreprises sont censées avoir un modèle de leur pays déjà
// appliqué par défaut. Elles peuvent modifier leur modèle et se le
// personnaliser. »
//
// CE QUI ÉTAIT CASSÉ, MESURÉ EN PRODUCTION AVANT CORRECTION
// ────────────────────────────────────────────────────────────────────────────
//   `getHolidaysForEnterprise()` chargeait TOUS les jours fériés globaux, sans
//   regarder le pays. `public_holidays` porte les fêtes de 8 pays (MA, SN, FR,
//   CI, BJ, CM, BE, CH) = 91 lignes globales. Résultat mesuré :
//
//     ANN-TEST (CM) ... 91 fériés reçus, dont 11 camerounais, 80 étrangers
//     ENNO546  (BJ) ... 91 fériés reçus, dont 11 béninois
//     PHAR050  (CG) ... 91 fériés reçus, dont 0 congolais
//     PICE480  (SN) ... 91 fériés reçus, dont 13 sénégalais
//
//   Et ces fêtes ne sont pas décoratives : `leaveBalanceService` s'en sert pour
//   ne pas décompter un jour férié non travaillé. Une entreprise béninoise
//   « chômait » donc Noël suisse et l'Armistice français.
//
// CE QUE CES TESTS VERROUILLENT
// ────────────────────────────────────────────────────────────────────────────
//   1. le pays de l'entreprise filtre les fêtes globales ;
//   2. une fête d'un autre pays ACTIVÉE par l'entreprise reste visible
//      (mesuré : EN-NOUS a 2 overrides actifs — un filtre sec les aurait tués) ;
//   3. une fête sans pays (`country_code` null) reste visible : elle est
//      universelle ;
//   4. une fête de son propre pays DÉSACTIVÉE par l'entreprise disparaît ;
//   5. ses fêtes propres (`enterprise_id = X`) ne sont jamais filtrées ;
//   6. une entreprise SANS pays enregistré garde l'ancien comportement ;
//   7. la requête ne filtre PAS sur l'année en amont (les récurrences
//      seraient cassées) — c'est un piège déjà rencontré sur ce fichier.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeEach, describe, expect, it, vi } from 'vitest'

// ── Un faux `db()` qui enregistre exactement ce qu'on lui demande ──────────
//  On ne teste pas PostgREST : on teste QUELLES fêtes on demande. C'est là
//  qu'était le bug — on demandait tout.
const appels = []

function chaine(busquer) {
  //  ⚠️ `is('enterprise_id', null)` CHANGE la requête : c'est ce qui sépare les
  //  fêtes GLOBALES (enterprise_id IS NULL) des fêtes PROPRES à l'entreprise.
  //  Un faux `db()` qui rend pareil dans les deux cas ne peut pas distinguer
  //  « la fête a été désactivée » de « la fête n'a pas été demandée ». C'est
  //  exactement pourquoi ce test a échoué au premier jet.
  let filtreGlobal = false
  const objet = {
    select: () => objet,
    eq: () => objet,
    is: (colonne, valeur) => {
      if (colonne === 'enterprise_id' && valeur === null) filtreGlobal = true
      return objet
    },
    or: (filtre) => {
      appels.push({ methode: 'or', filtre })
      return objet
    },
    order: () =>
      Promise.resolve({
        data: filtreGlobal ? busquer('globaux') : busquer('propres'),
        error: null,
      }),
    maybeSingle: () => Promise.resolve({ data: busquer(), error: null }),
    //  ⚠️ INDISPENSABLE : le vrai constructeur de requête Supabase est
    //  « thenable » — on peut l'attendre sans appeler `.order()`. Sans cette
    //  ligne, `await db().from(...).select('*').eq(...)` rendait l'objet
    //  lui-même, donc `data` valait `undefined`, et les overrides semblaient
    //  vides. C'est ce qui a fait échouer deux tests au premier jet.
    then: (resoudre, rejeter) =>
      Promise.resolve({ data: busquer(), error: null }).then(resoudre, rejeter),
  }
  return objet
}

//  ⚠️ `vi.mock` est remonté en haut du fichier : la fabrique ne peut PAS lire
//  `reponses`. On passe par `globalThis`, qui existe déjà quand elle s'exécute.
globalThis.__reponsesFeries = {}
vi.mock('../../lib/db', () => ({
  db: () => ({
    from: (table) => {
      appels.push({ table })
      return chaine((quoi) => {
        const tout = (globalThis.__reponsesFeries ?? {})[table] ?? []
        if (table !== 'public_holidays') return tout
        //  Les propres ont un `enterprise_id`, les globales n'en ont pas.
        return quoi === 'globaux'
          ? tout.filter((h) => h.enterprise_id === null)
          : tout.filter((h) => h.enterprise_id !== null)
      })
    },
  }),
}))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const { default: HolidayService } = await import('../holidayService')

const ferie = (id, pays, nom) => ({
  id,
  country_code: pays,
  name: nom,
  date: '2026-01-01',
  is_recurring: true,
  enterprise_id: null,
  is_worked: false,
  overtime_rate: null,
})

beforeEach(() => {
  appels.length = 0
  HolidayService._cache.clear()
  HolidayService._cacheExpiry.clear()
  globalThis.__reponsesFeries = {
    enterprises: { country_code: 'BJ' },
    public_holidays: [ferie('h1', 'BJ', 'Jour de l’An béninois')],
    enterprise_holiday_overrides: [],
  }
})

// ───────────────────────────────────────────────────────────────────────────
describe('le pays de l’entreprise décide des fêtes', () => {
  it('la requête filtre sur le pays de l’entreprise', async () => {
    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    const filtre = appels.find((a) => a.methode === 'or')
    expect(filtre).toBeTruthy()
    expect(filtre.filtre).toContain('country_code.eq.BJ')
  })

  it('elle ne demande plus TOUTES les fêtes du monde', async () => {
    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })
    const filtre = appels.find((a) => a.methode === 'or')
    //  Sans filtre, `.or` n'est même pas appelé : la requête rapatriait les
    //  91 lignes de 8 pays. C'est exactement le bug.
    expect(filtre.filtre).not.toContain('MA')
    expect(filtre.filtre).not.toContain('FR')
  })

  it('elle inclut les fêtes sans pays, qui sont universelles', async () => {
    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })
    const filtre = appels.find((a) => a.methode === 'or')
    expect(filtre.filtre).toContain('country_code.is.null')
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('la volonté de l’entreprise prime toujours', () => {
  it('une fête étrangère ACTIVÉE reste demandée', async () => {
    //  Mesuré en production : EN-NOUS a 2 overrides actifs sur ses propres
    //  fêtes. Un filtre sec les aurait fait disparaître — c'est le piège que
    //  ce test empêche de réintroduire.
    globalThis.__reponsesFeries.enterprise_holiday_overrides = [
      { holiday_id: 'h-etranger', is_enabled: true },
    ]

    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    const filtre = appels.find((a) => a.methode === 'or')
    expect(filtre.filtre).toContain('id.eq.h-etranger')
  })

  it('une fête étrangère DÉSACTIVÉE n’est pas demandée', async () => {
    //  218 overrides existent en base, presque tous à `false` : les entreprises
    //  ont déjà désactivé à la main les fêtes étrangères. On ne les redemande
    //  pas.
    globalThis.__reponsesFeries.enterprise_holiday_overrides = [
      { holiday_id: 'h-etranger', is_enabled: false },
    ]

    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    const filtre = appels.find((a) => a.methode === 'or')
    expect(filtre.filtre).not.toContain('id.eq.h-etranger')
  })

  it('une fête du pays DÉSACTIVÉE disparaît du résultat', async () => {
    globalThis.__reponsesFeries.enterprise_holiday_overrides = [{ holiday_id: 'h1', is_enabled: false }]

    const liste = await HolidayService.getHolidaysForEnterprise('ent-1', 2026, {
      strict: true,
    })

    expect(liste.map((h) => h.id)).not.toContain('h1')
  })

  it('une fête du pays gardée normalement est rendue', async () => {
    const liste = await HolidayService.getHolidaysForEnterprise('ent-1', 2026, {
      strict: true,
    })

    expect(liste.map((h) => h.id)).toContain('h1')
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les cas de repli ne cassent rien', () => {
  it('une entreprise SANS pays garde l’ancien comportement', async () => {
    //  On ne retire pas ses fêtes à une entreprise dont le pays est vide :
    //  elle perdrait des jours fériés du jour au lendemain, sans avertissement.
    globalThis.__reponsesFeries.enterprises = { country_code: null }

    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    expect(appels.find((a) => a.methode === 'or')).toBeUndefined()
  })

  it('ses fêtes propres ne sont jamais filtrées par le pays', async () => {
    globalThis.__reponsesFeries.public_holidays = [ferie('h1', 'BJ', 'Jour de l’An')]

    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    //  `public_holidays` est lu deux fois : les siennes, puis les globales.
    const lectures = appels.filter((a) => a.table === 'public_holidays')
    expect(lectures.length).toBe(2)
  })

  it('la requête ne filtre pas sur l’année en amont', async () => {
    //  ⚠️ PIÈGE CONNU DE CE FICHIER : une fête récurrente est stockée avec
    //  l'année de sa création (ex. 1998) et reprojetée sur l'année demandée
    //  par `_resolveHolidays`. Filtrer `date` en amont ferait disparaître
    //  toutes les récurrences.
    await HolidayService.getHolidaysForEnterprise('ent-1', 2026, { strict: true })

    const filtre = appels.find((a) => a.methode === 'or')
    expect(filtre.filtre).not.toContain('2026')
  })
})
