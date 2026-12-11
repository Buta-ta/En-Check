// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — CE QUE L'ÉCRAN DIT DU JOUR DE PAIEMENT
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CE TEST PROUVE, ET QUE LE TEST DU MODULE NE PROUVE PAS.
//
//    `rappelCloturePaie.test.js` vérifie que le calcul est juste. Il ne dit
//    rien du rendu — or le défaut est un défaut de SILENCE : l'écran
//    n'affichait rien du tout. C'est le composant qui doit parler.
//
//    On monte donc le vrai composant React et on regarde ce qui est réellement
//    écrit dans le DOM.
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import AlerteJourDePaiement from '../paie/AlerteJourDePaiement'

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
    root.render(<AlerteJourDePaiement {...props} />)
  })
}

const alerte = () => host.querySelector('[data-testid="alerte-jour-de-paiement"]')

describe('les jours conformes ne produisent AUCUN texte', () => {
  for (const jour of [1, 3, 5, 8]) {
    it(`le ${jour} n’affiche rien — les deux lectures sont dans le délai`, async () => {
      await rendre({ jourDuMois: jour, mois: '2026-06' })
      expect(alerte()).toBeNull()
      expect(host.textContent.trim()).toBe('')
    })
  }

  it('un champ vide n’affiche rien', async () => {
    await rendre({ jourDuMois: '', mois: '2026-06' })
    expect(host.textContent.trim()).toBe('')
  })

  it('un jour hors bornes n’affiche rien', async () => {
    await rendre({ jourDuMois: 45, mois: '2026-06' })
    expect(host.textContent.trim()).toBe('')
  })
})

describe('le doute est signalé sans accuser', () => {
  it('le 9 déclenche une alerte de niveau « ambigu »', async () => {
    await rendre({ jourDuMois: 9, mois: '2026-06' })
    const a = alerte()
    expect(a).toBeTruthy()
    expect(a.dataset.niveau).toBe('ambigu')
  })

  it('le message nomme les DEUX lectures et la date limite', async () => {
    await rendre({ jourDuMois: 9, mois: '2026-06' })
    const texte = alerte().textContent
    expect(texte).toContain('mois travaillé')
    expect(texte).toContain('2026-07-08')
    expect(texte).toContain('2026-07-09')
    expect(texte).toContain('ne peut pas trancher')
  })

  it('il ne dit PAS « hors délai » : ce n’est pas prouvé', async () => {
    await rendre({ jourDuMois: 15, mois: '2026-06' })
    expect(alerte().textContent).not.toContain('hors délai légal')
  })

  it('le 28 — le défaut du produit — est signalé comme à vérifier', async () => {
    //  ⚠️ Le défaut est 28. Il n'est pas illégal en soi ; c'est son application
    //     au mois suivant qui l'est. L'écran le dit, sans condamner le défaut
    //     légitime. C'est la nuance que le round devait rendre visible.
    await rendre({ jourDuMois: 28, mois: '2026-06' })
    expect(alerte().dataset.niveau).toBe('ambigu')
    expect(alerte().textContent).toContain('à vérifier')
  })
})

describe('l’article est toujours cité', () => {
  it('le composant porte l’article en attribut', async () => {
    await rendre({ jourDuMois: 9, mois: '2026-06' })
    expect(alerte().dataset.article).toBe('art. 222')
  })
})

describe('le jour qui n’existe pas est dit', () => {
  it('le 31 en février affiche le 28 et le SIGNALE', async () => {
    await rendre({ jourDuMois: 31, mois: '2026-02' })
    const texte = alerte().textContent
    expect(texte).toContain('2026-02-28')
    expect(host.querySelector('[data-testid="jour-ajuste"]')).toBeTruthy()
  })

  it('un jour normal ne déclenche pas la mention d’ajustement', async () => {
    await rendre({ jourDuMois: 15, mois: '2026-06' })
    expect(host.querySelector('[data-testid="jour-ajuste"]')).toBeNull()
  })
})

describe('le mois de travail change le verdict', () => {
  it('le 5 de décembre passe au 5 janvier, dans le délai', async () => {
    await rendre({ jourDuMois: 5, mois: '2026-12' })
    expect(host.textContent.trim()).toBe('')
  })

  it('le 15 de décembre reste hors délai s’il désigne janvier', async () => {
    await rendre({ jourDuMois: 15, mois: '2026-12' })
    expect(alerte().textContent).toContain('2027-01-08')
  })
})
