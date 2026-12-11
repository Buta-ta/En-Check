// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — L'ÉCRAN QUI EXPLIQUE LE RAPPEL
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import ExplicationRappelPaie from '../paie/ExplicationRappelPaie'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const rendre = async (props) => {
  await act(async () => {
    root.render(<ExplicationRappelPaie {...props} />)
  })
}

const RAPPEL = {
  semaineDu: '2026-06-29',
  semaineAu: '2026-07-05',
  heuresSuppComplete: 39,
  dejaPaye: 18,
  difference: 21,
  nature: 'rappel',
}

describe('sans rappel, aucun cadre', () => {
  it('ne rend rien du tout', async () => {
    await rendre({ rappel: null })
    expect(host.textContent.trim()).toBe('')
  })
})

describe('le rappel est montré comme une soustraction', () => {
  it('affiche les trois lignes', async () => {
    await rendre({ rappel: RAPPEL })
    expect(host.querySelectorAll('[data-testid="ligne-rappel"]')).toHaveLength(3)
  })

  it('la semaine entière : 39 h', async () => {
    await rendre({ rappel: RAPPEL })
    expect(host.textContent).toContain('39 h 00')
  })

  it('le déjà-payé : 18 h', async () => {
    await rendre({ rappel: RAPPEL })
    expect(host.textContent).toContain('18 h 00')
  })

  it('le solde : 21 h', async () => {
    await rendre({ rappel: RAPPEL })
    expect(host.textContent).toContain('21 h 00')
  })

  it('la semaine concernée est nommée', async () => {
    await rendre({ rappel: RAPPEL })
    expect(host.textContent).toContain('2026-06-29')
    expect(host.textContent).toContain('2026-07-05')
  })
})

describe('la mention « interprétation, pas un texte » est TOUJOURS là', () => {
  it('sur un rappel positif', async () => {
    await rendre({ rappel: RAPPEL })
    const m = host.querySelector('[data-testid="mention-interpretation"]')
    expect(m).toBeTruthy()
    expect(m.textContent).toContain('interprétation')
    expect(m.textContent).toContain('pas un texte')
  })

  it('sur une retenue aussi — surtout sur une retenue', async () => {
    //  ⚠️ Retenir de l'argent sur la base d'une règle maison est le cas où
    //     l'absence de mention serait la plus grave.
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 45, difference: -6, nature: 'retenue' } })
    expect(host.querySelector('[data-testid="mention-interpretation"]').textContent)
      .toContain('pas un texte')
  })

  it('elle cite les articles en conflit', async () => {
    await rendre({ rappel: RAPPEL })
    const t = host.querySelector('[data-testid="mention-interpretation"]').textContent
    expect(t).toContain('147')
    expect(t).toContain('222')
  })
})

describe('une retenue ne se déguise pas en rappel', () => {
  it('elle est signalée en clair', async () => {
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 45, difference: -6, nature: 'retenue' } })
    const m = host.querySelector('[data-testid="mention-retenue"]')
    expect(m).toBeTruthy()
    expect(m.textContent).toContain('retenue')
    expect(m.textContent).toContain('non versée')
  })

  it('elle porte le signe moins', async () => {
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 45, difference: -6, nature: 'retenue' } })
    expect(host.textContent).toContain('−6 h 00')
  })

  it('elle ne porte PAS la mention de solde nul', async () => {
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 45, difference: -6, nature: 'retenue' } })
    expect(host.querySelector('[data-testid="mention-solde-nul"]')).toBeNull()
  })
})

describe('un solde nul est dit, pas passé sous silence', () => {
  it('affiche « aucune régularisation n’est due »', async () => {
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 39, difference: 0, nature: 'solde' } })
    const m = host.querySelector('[data-testid="mention-solde-nul"]')
    expect(m).toBeTruthy()
    expect(m.textContent).toContain('aucune')
  })

  it('n’écrit pas de reprise', async () => {
    await rendre({ rappel: { ...RAPPEL, dejaPaye: 39, difference: 0, nature: 'solde' } })
    expect(host.querySelector('[data-testid="mention-retenue"]')).toBeNull()
  })
})

describe('l’écran accepte la forme brute du service', () => {
  it('recalcule le solde s’il ne le reçoit pas', async () => {
    //  ⚠️ `rappel_periode_precedente` peut arriver sans `nature` selon le
    //     chemin : l'écran ne doit pas afficher « — » pour autant.
    await rendre({
      rappel: {
        semaineDu: '2026-06-29',
        semaineAu: '2026-07-05',
        heuresSuppComplete: 39,
        dejaPaye: 18,
      },
    })
    expect(host.textContent).toContain('21 h 00')
  })
})
