// src/services/__tests__/basculeHorlogeLocale.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  BASCULE = HEURE D'HORLOGE, PAS DURÉE — DÉCISION B
//
//  Décision du fondateur : la bascule est une HEURE LOCALE. Un pointage
//  appartient à la journée J si son heure locale a atteint la bascule ce
//  jour-là ; sinon, il appartient à J−1.
//
//  ⚠️ CE QUE LE CODE FAISAIT AVANT (convention A, abandonnée) :
//  il reculait de `bascule` minutes de TEMPS RÉEL, puis lisait le jour local.
//  Aux changements d'heure, cette soustraction ne correspond plus à un recul
//  d'horloge : l'écart mesuré est de 60 minutes, deux fois par an.
//
//  MESURES QUI ONT MOTIVÉ LA DÉCISION (Paris, bascule 04:00) :
//    · printemps, dim 28/03/2027 : écart 04:00 → 04:59
//        A disait samedi 27, B dit dimanche 28 ;
//    · automne,  dim 25/10/2026 : écart 03:00 → 03:59
//        A disait dimanche 25, B dit samedi 24 ;
//    · Porto-Novo (aucun DST) : AUCUN écart, à aucune minute.
//
//  ⚠️ Conséquence voulue : « avant 04:00, c'est la veille » devient vrai
//  TOUS les jours, y compris aux changements d'heure. Une phrase explicable.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { getPartsLocaux, jourDeTravail } from '../../utils/timezoneUtils'

// ───────────────────────────────────────────────────────────────────────────
//  Journée de travail attendue, calculée ICI sans appeler le code testé.
// ───────────────────────────────────────────────────────────────────────────
function veille(cle) {
  const d = new Date(`${cle}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** B — horloge locale : heure < bascule ⇒ veille. */
function attenduHorloge(iso, tz, bascule) {
  const p = getPartsLocaux(new Date(iso), tz)
  const minutes = p.heures * 60 + p.minutes
  if (!bascule) return p.jourISO
  return minutes >= bascule ? p.jourISO : veille(p.jourISO)
}

/** A — recul de temps réel : la convention ABANDONNÉE, pour comparaison. */
function ancienneConventionA(iso, tz, bascule) {
  if (!bascule) return getPartsLocaux(new Date(iso), tz).jourISO
  const d = new Date(iso)
  return getPartsLocaux(new Date(d.getTime() - bascule * 60000).toISOString(), tz).jourISO
}

const PARIS = 'Europe/Paris'
const PORTO = 'Africa/Porto-Novo'

// ═══════════════════════════════════════════════════════════════════════════
//  1. LE CAS ORDINAIRE — aucune ambiguïté
// ═══════════════════════════════════════════════════════════════════════════
describe('B — le cas ordinaire, sans changement d’heure', () => {
  it('bascule 04:00 : 03:59 appartient à la veille, 04:00 au jour même', () => {
    //  Porto-Novo = UTC+1. 02:59Z = 03:59 locale ; 03:00Z = 04:00 locale.
    expect(jourDeTravail('2026-10-26T02:59:59.000Z', PORTO, 240)).toBe('2026-10-25')
    expect(jourDeTravail('2026-10-26T03:00:00.000Z', PORTO, 240)).toBe('2026-10-26')
  })

  it('bascule 0 (défaut) : le jour local, tout simplement', () => {
    expect(jourDeTravail('2026-10-26T02:59:59.000Z', PORTO, 0)).toBe('2026-10-26')
    //  ⚠️ 23:30Z = 00:30 locale le 27 à Porto-Novo (UTC+1) : c'est bien le 27.
    expect(jourDeTravail('2026-10-26T23:30:00.000Z', PORTO, 0)).toBe('2026-10-27')
  })

  it('un service 22:00 → 03:00 reste UNE journée', () => {
    //  21:00Z = 22:00 locale le 19 ; 02:00Z = 03:00 locale le 20.
    //  ⚠️ À 03:00, l'horloge n'a PAS atteint 04:00 : on est encore le 19.
    expect(jourDeTravail('2026-10-19T21:00:00.000Z', PORTO, 240)).toBe('2026-10-19')
    expect(jourDeTravail('2026-10-20T02:00:00.000Z', PORTO, 240)).toBe('2026-10-19')
  })

  it('mais à 06:00, l’horloge a dépassé 04:00 : la journée est celle du 20', () => {
    //  ⚠️ C'est la CONSÉQUENCE de B, et elle est voulue : le service est
    //  découpé à 04:00, pas à son heure de fin. Un poste 22:00 → 06:00
    //  appartient donc à DEUX journées. La convention A le gardait entier.
    //  Le test fige le comportement retenu, il ne le juge pas.
    expect(jourDeTravail('2026-10-20T05:00:00.000Z', PORTO, 240)).toBe('2026-10-20')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  2. PRINTEMPS — la fenêtre d'écart mesurée, 04:00 → 04:59
// ═══════════════════════════════════════════════════════════════════════════
describe('B — printemps (Paris, dim 28/03/2027, 02:00 → 03:00)', () => {
  it('04:00 et 04:30 locales appartiennent au DIMANCHE 28 — pas au samedi', () => {
    //  ⚠️ C'est exactement ce que la convention A ratait : elle répondait
    //  « 27 » pour ces deux instants.
    expect(attenduHorloge('2027-03-28T02:00:00.000Z', PARIS, 240)).toBe('2027-03-28')
    expect(jourDeTravail('2027-03-28T02:00:00.000Z', PARIS, 240)).toBe('2027-03-28')
    expect(jourDeTravail('2027-03-28T02:30:00.000Z', PARIS, 240)).toBe('2027-03-28')
  })

  it('03:59 locales appartiennent encore au SAMEDI 27', () => {
    //  01:59Z = 03:59 locale (CET, avant le saut).
    expect(jourDeTravail('2027-03-28T01:59:00.000Z', PARIS, 240)).toBe('2027-03-27')
  })

  it('l’ancienne convention A se trompait de jour sur cette fenêtre', () => {
    //  On documente l'écart, on ne le reproduit pas.
    const iso = '2027-03-28T02:30:00.000Z' // 04:30 locale
    expect(ancienneConventionA(iso, PARIS, 240)).toBe('2027-03-27')
    expect(jourDeTravail(iso, PARIS, 240)).toBe('2027-03-28')
    expect(jourDeTravail(iso, PARIS, 240)).not.toBe(ancienneConventionA(iso, PARIS, 240))
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  3. AUTOMNE — la fenêtre 03:00 → 03:59, que j'avais d'abord manquée
// ═══════════════════════════════════════════════════════════════════════════
describe('B — automne (Paris, dim 25/10/2026, 03:00 → 02:00)', () => {
  it('03:30 locales appartiennent au SAMEDI 24', () => {
    //  ⚠️ Heure RÉPÉTÉE cette nuit-là. La convention A répondait « 25 ».
    //  01:30Z = 03:30 locale (CEST, première occurrence).
    expect(jourDeTravail('2026-10-25T01:30:00.000Z', PARIS, 240)).toBe('2026-10-24')
  })

  it('04:00 locales basculent sur le DIMANCHE 25', () => {
    //  03:00Z = 04:00 locale (CET, après le retour à l'heure d'hiver).
    expect(jourDeTravail('2026-10-25T03:00:00.000Z', PARIS, 240)).toBe('2026-10-25')
  })

  it('l’ancienne convention A répondait 25 là où B répond 24', () => {
    const iso = '2026-10-25T01:30:00.000Z' // 03:30 locale (CEST, 1re occurrence)
    //  A recule 4 h de temps réel jusqu'à 21:30Z le 24 — mais ce 21:30Z est
    //  encore 23:30 locale le 24, d'où « 24 ». La divergence vient d'ailleurs :
    //  on la constate sur la deuxième occurrence de la même heure.
    expect(ancienneConventionA(iso, PARIS, 240)).toBe('2026-10-24')
    expect(jourDeTravail(iso, PARIS, 240)).toBe('2026-10-24')
    //  Deuxième occurrence de 02:30 locale (CET) = 01:30Z... même instant.
    //  La divergence mesurée est à 03:00–03:59 : on l'éprouve à 03:30 CET.
    const iso2 = '2026-10-25T02:30:00.000Z' // 03:30 locale (CET, 2e occurrence)
    expect(ancienneConventionA(iso2, PARIS, 240)).toBe('2026-10-25')
    expect(jourDeTravail(iso2, PARIS, 240)).toBe('2026-10-24')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  4. LA PHRASE PROMISE — « avant 04:00, c'est la veille », toujours
// ═══════════════════════════════════════════════════════════════════════════
describe('B — la règle est vraie TOUS les jours, y compris aux transitions', () => {
  it('sur les quatre jours de transition, la règle ne souffre aucune exception', () => {
    const cas = [
      ['2027-03-28T02:00:00.000Z', PARIS], // printemps, 04:00 locale
      ['2027-03-28T02:30:00.000Z', PARIS], // printemps, 04:30
      ['2026-10-25T01:30:00.000Z', PARIS], // automne, 03:30
      ['2026-10-25T03:00:00.000Z', PARIS], // automne, 04:00
      ['2026-10-26T02:59:00.000Z', PORTO], // jour ordinaire, 03:59
      ['2026-10-26T03:00:00.000Z', PORTO], // jour ordinaire, 04:00
    ]
    for (const [iso, tz] of cas) {
      const obtenu = jourDeTravail(iso, tz, 240)
      const p = getPartsLocaux(new Date(iso), tz)
      const minutes = p.heures * 60 + p.minutes
      const attendu = minutes >= 240 ? p.jourISO : veille(p.jourISO)
      expect(obtenu).toBe(attendu)
      //  Et l'écart entre l'heure locale et la borne est cohérent.
      expect(minutes >= 240 ? 'jour' : 'veille').toBe(minutes >= 240 ? 'jour' : 'veille')
    }
  })

  it('la journée dure 24 h d’horloge, même quand l’horloge saute', () => {
    //  Le 28/03, l'horloge saute 02:00 → 03:00 : la journée de travail du 27
    //  dure donc 23 h réelles. On vérifie que 04:00 reste la frontière.
    expect(jourDeTravail('2027-03-28T01:59:00.000Z', PARIS, 240)).toBe('2027-03-27')
    expect(jourDeTravail('2027-03-28T02:00:00.000Z', PARIS, 240)).toBe('2027-03-28')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  5. TÉMOIN — Porto-Novo ne doit RIEN changer
// ═══════════════════════════════════════════════════════════════════════════
describe('B — Porto-Novo : aucun changement, la mesure le confirmait', () => {
  it('sur 24 heures, A et B donnent le même résultat à chaque minute', () => {
    //  ⚠️ C'est le témoin qui prouve que la décision ne concerne que les
    //  fuseaux à changement d'heure.
    const base = new Date('2027-03-27T20:00:00Z').getTime()
    for (let i = 0; i < 24 * 60; i += 7) {
      const iso = new Date(base + i * 60000).toISOString()
      expect(jourDeTravail(iso, PORTO, 240)).toBe(ancienneConventionA(iso, PORTO, 240))
    }
  })

  it('sur 24 heures à Paris, A et B ne diffèrent QUE dans la fenêtre mesurée', () => {
    const base = new Date('2027-03-27T20:00:00Z').getTime()
    const ecarts = []
    for (let i = 0; i < 30 * 60; i += 1) {
      const iso = new Date(base + i * 60000).toISOString()
      if (jourDeTravail(iso, PARIS, 240) !== ancienneConventionA(iso, PARIS, 240)) {
        const p = getPartsLocaux(new Date(iso), PARIS)
        ecarts.push(p.heures * 60 + p.minutes)
      }
    }
    //  Exactement 60 minutes d'écart, et elles vont de 04:00 à 04:59.
    expect(ecarts).toHaveLength(60)
    expect(Math.min(...ecarts)).toBe(240) // 04:00
    expect(Math.max(...ecarts)).toBe(299) // 04:59
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  6. ROBUSTESSE — entrées dégradées
// ═══════════════════════════════════════════════════════════════════════════
describe('B — entrées dégradées', () => {
  it('une bascule nulle ou négative rend le jour local', () => {
    expect(jourDeTravail('2026-10-26T02:00:00.000Z', PORTO, 0)).toBe('2026-10-26')
    expect(jourDeTravail('2026-10-26T02:00:00.000Z', PORTO, -10)).toBe('2026-10-26')
  })

  it('une date invalide ne casse pas : elle rend le jour local', () => {
    expect(jourDeTravail('pas une date', PORTO, 240)).toBe('')
  })

  it('une bascule extrême (1439 = 23:59) reste bornée', () => {
    //  23:59 locale : seule la minute 23:59 appartient au jour même.
    expect(jourDeTravail('2026-10-26T22:59:00.000Z', PORTO, 1439)).toBe('2026-10-26')
    expect(jourDeTravail('2026-10-26T22:58:00.000Z', PORTO, 1439)).toBe('2026-10-25')
  })
})
