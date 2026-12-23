// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — CE QUE LE BULLETIN PORTE, ET QUE PERSONNE NE VOYAIT
// ═══════════════════════════════════════════════════════════════════════════
//
// Deux composants extraits de `FichesPaie.jsx` pour respecter la garde des
// 2 000 lignes. Extraction oblige : ils doivent être testés seuls, sinon on a
// déplacé du code sans rien prouver.

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'

vi.mock('../BlocFiscalBulletin', () => ({
  BlocFiscalBulletin: () => <div data-testid="bloc-fiscal-stub" />,
}))

import EtatClotureBulletin from '../paie/EtatClotureBulletin'
import PanneauFiscalBulletin from '../paie/PanneauFiscalBulletin'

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

const rendre = async (element) => {
  await act(async () => {
    root.render(element)
  })
}

const S = { taxBlock: {} }

describe('EtatClotureBulletin', () => {
  it('un bulletin COMPLET n’affiche rien — pas de badge « tout va bien »', async () => {
    await rendre(<EtatClotureBulletin etatCloture={{ etat: 'complet' }} />)
    expect(host.textContent.trim()).toBe('')
  })

  it('un bulletin sans état n’affiche rien — le silence n’est pas une affirmation', async () => {
    await rendre(<EtatClotureBulletin etatCloture={null} />)
    expect(host.textContent.trim()).toBe('')
  })

  it('un bulletin PROVISOIRE le dit', async () => {
    await rendre(
      <EtatClotureBulletin
        etatCloture={{
          etat: 'provisoire',
          motif: 'La semaine du 29/06 sera soldée en juillet.',
          semainesEnAttente: [{ lundi: '2026-06-29', dimanche: '2026-07-05' }],
        }}
      />,
    )
    const el = host.querySelector('[data-testid="etat-cloture-bulletin"]')
    expect(el.dataset.etat).toBe('provisoire')
    expect(el.textContent).toContain('provisoire')
    expect(el.textContent).toContain('29/06')
  })

  it('il nomme la semaine à solder', async () => {
    await rendre(
      <EtatClotureBulletin
        etatCloture={{
          etat: 'provisoire',
          motif: 'm',
          semainesEnAttente: [{ lundi: '2026-06-29', dimanche: '2026-07-05' }],
        }}
      />,
    )
    const s = host.querySelector('[data-testid="semaines-en-attente"]')
    expect(s.textContent).toContain('2026-06-29')
    expect(s.textContent).toContain('2026-07-05')
  })

  it('un état INCONNU ne se présente pas comme provisoire', async () => {
    await rendre(<EtatClotureBulletin etatCloture={{ etat: 'inconnu', motif: 'pas de barème' }} />)
    const el = host.querySelector('[data-testid="etat-cloture-bulletin"]')
    expect(el.dataset.etat).toBe('inconnu')
    expect(el.textContent).toContain('inconnu')
    expect(el.textContent).toContain('pas de barème')
  })
})

describe('PanneauFiscalBulletin', () => {
  it('sans fiscalité calculée, il ne rend RIEN', async () => {
    //  ⚠️ Un cadre vide laisserait croire que l'impôt est nul.
    await rendre(<PanneauFiscalBulletin row={{ earnings: [] }} S={S} />)
    expect(host.textContent.trim()).toBe('')
  })

  it('avec fiscalité, il affiche le titre et le détail', async () => {
    await rendre(<PanneauFiscalBulletin row={{ taxation: { tax: {} } }} S={S} />)
    expect(host.textContent).toContain('Fiscalité')
    expect(host.querySelector('[data-testid="bloc-fiscal-stub"]')).toBeTruthy()
  })

  it('il porte le badge « barème à vérifier » quand l’impôt est provisoire', async () => {
    await rendre(
      <PanneauFiscalBulletin row={{ taxation: { impot_a_verifier: true } }} S={S} />,
    )
    expect(host.querySelector('[data-testid="badge-bareme-a-verifier"]').textContent)
      .toContain('Barème à vérifier')
  })

  it('il porte l’avertissement fiscal, sans le résumer', async () => {
    await rendre(
      <PanneauFiscalBulletin
        row={{ taxation: { avertissement: 'Barème 2025 non daté : à confirmer.' } }}
        S={S}
      />,
    )
    expect(host.querySelector('[data-testid="avertissement-fiscal"]').textContent)
      .toContain('Barème 2025 non daté')
  })

  it('reformule le message fiscal générique sans masquer le caractère provisoire', async () => {
    await rendre(<PanneauFiscalBulletin row={{ taxation: { impot_a_verifier: true, avertissement: '⚠️ Les règles d’impôt du pays « Bénin » n’ont pas été vérifiées avec un bulletin réel.' } }} S={S} />)
    expect(host.textContent).toContain('Contrôle fiscal requis')
    expect(host.textContent).toContain('net reste provisoire')
    expect(host.textContent).not.toContain('bulletin réel')
  })

  it('pas d’avertissement, pas de cadre d’avertissement', async () => {
    await rendre(<PanneauFiscalBulletin row={{ taxation: {} }} S={S} />)
    expect(host.querySelector('[data-testid="avertissement-fiscal"]')).toBeNull()
  })
})
