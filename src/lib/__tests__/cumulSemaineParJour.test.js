// src/lib/__tests__/cumulSemaineParJour.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 186 — « CE JOUR-LÀ, DANS SA SEMAINE »
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  lundiDeLaSemaine,
  dimancheDeLaSemaine,
  cumulSemaineParJour,
} from '../cumulSemaineParJour'

/*  ⚠️ LES VRAIES DONNÉES D'HIPPO, SEMAINE DU 7/12/2026.
      662 + 236 + 636 + 1013 = 2547 min = 42 h 27.
      C'est le chiffre que la paie paie (2 h 27 d'heures sup), et c'est celui
      que l'écran doit désormais montrer à côté de chaque journée. */
const SEMAINE_HIPPO = [
  { dateStr: '2026-12-07', totalSecondes: 662 * 60 },
  { dateStr: '2026-12-08', totalSecondes: 236 * 60 },
  { dateStr: '2026-12-09', totalSecondes: 636 * 60 },
  { dateStr: '2026-12-10', totalSecondes: 1013 * 60 },
]

describe('lundiDeLaSemaine', () => {
  it('le lundi est son propre lundi', () => {
    expect(lundiDeLaSemaine('2026-12-07')).toBe('2026-12-07')
  })

  it('le dimanche ferme SA semaine, il ne l’ouvre pas', () => {
    //  ⚠️ La semaine court du lundi au dimanche (art. 147). Un dimanche
    //     appartient à la semaine qui vient de s'écouler, pas à la suivante.
    expect(lundiDeLaSemaine('2026-12-13')).toBe('2026-12-07')
  })

  it('les quatre jours d’Hippo tombent sur le même lundi', () => {
    for (const j of SEMAINE_HIPPO) {
      expect(lundiDeLaSemaine(j.dateStr)).toBe('2026-12-07')
    }
  })

  it('le 10/12 avec son heure ne dérive pas', () => {
    //  ⚠️ Les `check_time` de la base portent l'heure. On ne garde que le jour :
    //     une conversion de fuseau ferait changer la semaine.
    expect(lundiDeLaSemaine('2026-12-10T23:44:13.611Z')).toBe('2026-12-07')
    expect(lundiDeLaSemaine('2026-12-13T23:00:00Z')).toBe('2026-12-07')
  })

  it('une date illisible rend null, jamais une semaine inventée', () => {
    expect(lundiDeLaSemaine(null)).toBeNull()
    expect(lundiDeLaSemaine('')).toBeNull()
    expect(lundiDeLaSemaine('pas une date')).toBeNull()
    expect(lundiDeLaSemaine(undefined)).toBeNull()
  })

  it('franchit correctement une fin d’année', () => {
    //  Le 1ᵉʳ janvier 2027 est un vendredi : sa semaine commence le 28/12/2026.
    expect(lundiDeLaSemaine('2027-01-01')).toBe('2026-12-28')
  })
})

describe('dimancheDeLaSemaine', () => {
  it('rend le dimanche, sept jours après le lundi', () => {
    expect(dimancheDeLaSemaine('2026-12-07')).toBe('2026-12-13')
  })

  it('accepte n’importe quel jour de la semaine', () => {
    //  ⚠️ On normalise d'abord au lundi : passer le 10/12 doit rendre le 13/12,
    //     pas le 17/12.
    expect(dimancheDeLaSemaine('2026-12-10')).toBe('2026-12-13')
  })
})

describe('cumulSemaineParJour — les vrais chiffres', () => {
  it('chaque journée d’Hippo voit les 42 h 27 de sa semaine', () => {
    const { parJour } = cumulSemaineParJour(SEMAINE_HIPPO)
    for (const j of SEMAINE_HIPPO) {
      expect(parJour.get(j.dateStr).cumulSemaine).toBe(2547 * 60)
    }
  })

  it('la journée de 16 h 53 et celle de 3 h 56 portent le MÊME cumul', () => {
    //  ⚠️ C'EST TOUTE LA CORRECTION. Deux journées très différentes, une seule
    //     semaine : elles se jugent ensemble, pas l'une contre l'autre.
    const { parJour } = cumulSemaineParJour(SEMAINE_HIPPO)
    expect(parJour.get('2026-12-10').cumulSemaine)
      .toBe(parJour.get('2026-12-08').cumulSemaine)
  })

  it('les bornes affichées sont le lundi et le dimanche', () => {
    const { parJour } = cumulSemaineParJour(SEMAINE_HIPPO)
    const cumul = parJour.get('2026-12-10')
    expect(cumul.debut).toBe('2026-12-07')
    expect(cumul.fin).toBe('2026-12-13')
  })

  it('la semaine de 4 jours est signalée incomplète', () => {
    //  ⚠️ 4 jours chargés sur 7 : le cumul porte sur ce qu'on a, et l'écran doit
    //     le dire. Un total muet sur son étendue se lit comme un total complet.
    const { parJour, semaines } = cumulSemaineParJour(SEMAINE_HIPPO)
    expect(parJour.get('2026-12-10').partiel).toBe(true)
    expect(parJour.get('2026-12-10').joursFournis).toBe(4)
    expect(semaines[0].partiel).toBe(true)
  })

  it('une semaine complète de 7 jours n’est pas signalée partielle', () => {
    const sept = [
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
      '2026-12-11', '2026-12-12', '2026-12-13',
    ].map((dateStr) => ({ dateStr, totalSecondes: 3600 }))
    const { parJour, semaines } = cumulSemaineParJour(sept)
    expect(parJour.get('2026-12-07').partiel).toBe(false)
    expect(semaines[0].joursFournis).toBe(7)
    expect(semaines[0].secondes).toBe(7 * 3600)
  })
})

describe('cumulSemaineParJour — les cas qui cassent', () => {
  it('deux semaines ne se mélangent pas', () => {
    const mixte = [
      { dateStr: '2026-12-06', totalSecondes: 3600 }, // dimanche, semaine précédente
      { dateStr: '2026-12-07', totalSecondes: 7200 }, // lundi, semaine suivante
    ]
    const { parJour, semaines } = cumulSemaineParJour(mixte)
    expect(parJour.get('2026-12-06').lundi).toBe('2026-11-30')
    expect(parJour.get('2026-12-07').lundi).toBe('2026-12-07')
    expect(parJour.get('2026-12-06').cumulSemaine).toBe(3600)
    expect(parJour.get('2026-12-07').cumulSemaine).toBe(7200)
    expect(semaines).toHaveLength(2)
  })

  it('les semaines sortent dans l’ordre chronologique', () => {
    //  ⚠️ L'ordre est celui du tri des clés, pas celui de l'insertion : un écran
    //     qui saute d'une semaine à l'autre est illisible.
    const desordre = [
      { dateStr: '2026-12-14', totalSecondes: 3600 },
      { dateStr: '2026-12-01', totalSecondes: 3600 },
      { dateStr: '2026-12-07', totalSecondes: 3600 },
    ]
    const { semaines } = cumulSemaineParJour(desordre)
    expect(semaines.map((s) => s.lundi)).toEqual([
      '2026-11-30', '2026-12-07', '2026-12-14',
    ])
  })

  it('lit `totalSeconds` autant que `totalSecondes`', () => {
    //  ⚠️ Le produit emploie les deux orthographes. N'en lire qu'une rendrait
    //     une semaine à zéro pour une lettre — la faute du round 184.
    const { semaines } = cumulSemaineParJour([
      { dateStr: '2026-12-07', totalSeconds: 1800 },
      { dateStr: '2026-12-08', totalSecondes: 1800 },
    ])
    expect(semaines[0].secondes).toBe(3600)
  })

  it('ignore les journées illisibles sans perdre les autres', () => {
    const { semaines, parJour } = cumulSemaineParJour([
      { dateStr: null, totalSecondes: 999 },
      { dateStr: '2026-12-07', totalSecondes: 3600 },
    ])
    expect(semaines).toHaveLength(1)
    expect(parJour.get('2026-12-07').cumulSemaine).toBe(3600)
  })

  it('une journée à zéro ne fabrique pas de minutes', () => {
    const { parJour } = cumulSemaineParJour([
      { dateStr: '2026-12-07', totalSecondes: 0 },
    ])
    expect(parJour.get('2026-12-07').cumulSemaine).toBe(0)
  })

  it('un tableau vide rend des structures vides, pas une erreur', () => {
    const { parJour, semaines } = cumulSemaineParJour([])
    expect(parJour.size).toBe(0)
    expect(semaines).toEqual([])
  })

  it('ne mutant pas l’entrée', () => {
    const entree = [{ dateStr: '2026-12-07', totalSecondes: 3600 }]
    cumulSemaineParJour(entree)
    expect(entree[0]).toEqual({ dateStr: '2026-12-07', totalSecondes: 3600 })
  })
})
