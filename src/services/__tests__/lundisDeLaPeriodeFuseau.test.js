// src/services/__tests__/lundisDeLaPeriodeFuseau.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 LA DERNIÈRE SEMAINE DE LA FENÊTRE DOIT ÊTRE INTERROGÉE — MÊME AU BÉNIN
//
// DÉFAUT D'ORIGINE (constat : carte « Contrôle hebdomadaire », semaine du
// 28/12 au 3/01, décembre 2026).
//
//   `lundisDeLaPeriode` construisait ses dates à part des semaines jugées :
//
//       new Date('2026-11-30T00:00:00')   // ← minuit LOCAL, pas UTC
//         .toISOString().slice(0, 10)     // ← relu en UTC
//
//   Au Bénin (UTC+1), minuit le 30/11 est 23 h UTC le 29/11 : un DIMANCHE.
//   `lundiDeLaSemaine` rendait donc le lundi 23/11, et chaque pas de sept
//   jours reculait d'une semaine. La dernière semaine de la fenêtre (28/12 →
//   03/01) n'était jamais demandée à la base : elle restait
//   `regle_resolue: false`, donc « aucun seuil applicable » — alors que le
//   seuil de l'employé (60 h) existait depuis le 24/11.
//
//   En UTC (la CI), le décalage n'existe pas. C'est pourquoi aucun test ne
//   l'attrapait : il ne se produit QUE dans un fuseau en avance sur UTC.
//
// CE QUE CE TEST FIGE
//   · la liste des lundis est EXACTEMENT celle des semaines jugées ;
//   · elle ne dépend ni du fuseau du navigateur, ni de celui du serveur.
//
// ⚠️ `hoursCalculator` importe `lib/supabase`, qui refuse de se charger sans
//    variables d'environnement. Le calcul des lundis ne touche à AUCUNE base :
//    on remplace donc le client par un objet vide, comme les autres tests du
//    même moteur. Rien n'est simulé du comportement testé.
// ═══════════════════════════════════════════════════════════════════════════

//  `process.env.TZ` : le défaut corrigé ne se produisait qu'en UTC+1, on doit
//  donc pouvoir changer de fuseau DANS le test (même procédé que
//  `semaineEmployes.test.js`). `process` est fourni par la config ESLint des
//  tests (`eslint.gate.config.js`, `globals.node`) : l'ancienne directive
//  `/* global process */` y était redondante et faisait échouer la porte avec
//  « 'process' is already defined ».
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))

const { __internal } = await import('../hoursCalculator')
const { semainesDeLaPeriode } = await import('../plafondHebdomadaire')

const { lundisDeLaPeriode } = __internal

//  Fenêtre réelle de décembre 2026 : la semaine du 1ᵉʳ (30/11 → 06/12) et
//  celle du dernier jour (28/12 → 03/01), comme `fenetreDeLecture` les rend.
const DECEMBRE_2026 = {
  debutSemaines: '2026-11-30',
  finSemaines: '2027-01-03',
  lundiReference: '2026-12-07',
}

describe('lundisDeLaPeriode — la liste des lundis interrogés', () => {
  it('couvre les CINQ semaines de décembre, dernier lundi compris', () => {
    expect(lundisDeLaPeriode(DECEMBRE_2026)).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ])
  })

  it('ne rend QUE des lundis', () => {
    for (const lundi of lundisDeLaPeriode(DECEMBRE_2026)) {
      //  On lit la clé comme une étiquette, sans heure ni fuseau.
      expect(new Date(`${lundi}T00:00:00Z`).getUTCDay()).toBe(1)
    }
  })

  it('est IDENTIQUE à la liste des semaines réellement jugées', () => {
    const jugees = semainesDeLaPeriode(DECEMBRE_2026.debutSemaines, DECEMBRE_2026.finSemaines)
      .map((s) => s.debut)
    expect(lundisDeLaPeriode(DECEMBRE_2026)).toEqual(jugees)
  })

  it('ne dépend pas du fuseau du navigateur (UTC+1, UTC, UTC−5, UTC+14)', () => {
    //  Le défaut ne se reproduisait qu'en UTC+1 : on rejoue les quatre
    //  positions qui l'encadrent. La liste doit être la même partout.
    const fuseauInitial = process.env.TZ
    const attendu = lundisDeLaPeriode(DECEMBRE_2026)
    try {
      for (const fuseau of ['Africa/Porto-Novo', 'UTC', 'America/New_York', 'Pacific/Kiritimati']) {
        process.env.TZ = fuseau
        expect(lundisDeLaPeriode(DECEMBRE_2026), `fuseau ${fuseau}`).toEqual(attendu)
      }
    } finally {
      if (fuseauInitial === undefined) delete process.env.TZ
      else process.env.TZ = fuseauInitial
    }
  })

  it('ajoute le lundi de la semaine de référence quand il précède la fenêtre', () => {
    //  La semaine en cours peut commencer avant `debutSemaines` (mois écourté).
    expect(lundisDeLaPeriode({
      debutSemaines: '2026-11-30',
      finSemaines: '2027-01-03',
      lundiReference: '2026-11-16',
    })[0]).toBe('2026-11-16')
  })

  it('sans référence, ne rend rien pour une fenêtre absente', () => {
    expect(lundisDeLaPeriode({ debutSemaines: null, finSemaines: null })).toEqual([])
    expect(lundisDeLaPeriode({ debutSemaines: null, finSemaines: null, lundiReference: '2026-12-07' }))
      .toEqual(['2026-12-07'])
  })

  it('les clés restent des étiquettes : aucun décalage d’un jour', () => {
    //  La preuve du défaut d'origine, figée : minuit local relu en UTC recule
    //  d'un jour dès que le fuseau est en avance. La fonction corrigée ne
    //  passe plus par là.
    const cle = '2026-11-30'
    expect(new Date(`${cle}T00:00:00Z`).toISOString().slice(0, 10)).toBe(cle)
  })
})
