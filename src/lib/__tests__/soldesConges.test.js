/**
 * SOLDES DE CONGÉS — sorti de `FichesPaie.jsx` sans changer un chiffre
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Le déplacement d'une fonction qui MARCHE est le moment où l'on casse
 * silencieusement les cas limites. Ces tests figent donc le comportement
 * d'avant : mêmes champs, mêmes zéros, même silence sur l'échec.
 */

import { describe, it, expect, vi } from 'vitest'
import { fabriquerChargeurSoldes } from '../soldesConges'

const SALARIES = [{ id: 'e1' }, { id: 'e2' }, { id: 'e3' }]

describe('1. Le résultat garde les trois nombres de l’écran', () => {
  it('acquired, taken, remaining — dans cet ordre de sens', async () => {
    const lireSolde = vi.fn(async () => ({ total_acquired: 18, total_taken: 4, balance: 14 }))
    const soldes = await fabriquerChargeurSoldes({ lireSolde })([{ id: 'e1' }], 2026)
    expect(soldes.e1).toEqual({ acquired: 18, taken: 4, remaining: 14 })
  })

  it('l’année demandée est passée au service, telle quelle', async () => {
    const lireSolde = vi.fn(async () => ({}))
    await fabriquerChargeurSoldes({ lireSolde })(SALARIES, 2026)
    expect(lireSolde).toHaveBeenCalledTimes(3)
    expect(lireSolde.mock.calls.every(([, y]) => y === 2026)).toBe(true)
  })
})

describe('2. Les zéros sont ceux d’avant, pas des `undefined`', () => {
  it('un service qui rend des champs vides donne 0, jamais NaN', async () => {
    const soldes = await fabriquerChargeurSoldes({ lireSolde: async () => ({}) })([{ id: 'e1' }], 2026)
    expect(soldes.e1).toEqual({ acquired: 0, taken: 0, remaining: 0 })
  })

  it('un service qui rend null ne fait pas planter', async () => {
    const soldes = await fabriquerChargeurSoldes({ lireSolde: async () => null })([{ id: 'e1' }], 2026)
    expect(soldes.e1).toEqual({ acquired: 0, taken: 0, remaining: 0 })
  })
})

describe('3. Un salarié illisible ne fait pas tomber les autres', () => {
  it('les autres soldes sont rendus quand même', async () => {
    const lireSolde = vi.fn(async (id) => {
      if (id === 'e2') throw new Error('réseau')
      return { total_acquired: 12, total_taken: 0, balance: 12 }
    })
    const soldes = await fabriquerChargeurSoldes({ lireSolde })(SALARIES, 2026)
    expect(Object.keys(soldes).sort()).toEqual(['e1', 'e3'])
    //  e2 n'est PAS à zéro : il est inconnu. Un zéro affiché ferait croire
    //  à un salarié sans droit, ce qui est une autre information.
    expect(soldes.e2).toBeUndefined()
  })
})

describe('4. Contre-épreuve', () => {
  it('une liste vide ne fait aucun appel', async () => {
    const lireSolde = vi.fn()
    expect(await fabriquerChargeurSoldes({ lireSolde })([], 2026)).toEqual({})
    expect(await fabriquerChargeurSoldes({ lireSolde })(undefined, 2026)).toEqual({})
    expect(lireSolde).not.toHaveBeenCalled()
  })

  it('l’appel est fait une fois par salarié, pas deux', async () => {
    const lireSolde = vi.fn(async () => ({}))
    await fabriquerChargeurSoldes({ lireSolde })(SALARIES, 2026)
    expect(lireSolde).toHaveBeenCalledTimes(SALARIES.length)
  })
})
