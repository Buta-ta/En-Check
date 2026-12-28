// @vitest-environment jsdom
/**
 * Tests de la SAISIE AMO EN SÉRIE.
 *
 * ⚠️ Le projet n'a PAS `@testing-library/react` : `createRoot` + `act`.
 *
 * CE QUE CES TESTS PROTÈGENT — ce sont les règles qui coûtent de l'argent :
 *   1. La prime n'est écrite que si quelqu'un la saisit. Une ligne laissée
 *      vide s'enregistre `null`, jamais 0 ni le tarif de référence.
 *   2. Une couverture déjà chiffrée est HORS du lot par défaut.
 *   3. Les valeurs communes s'écrivent sur TOUTES les lignes du lot.
 *   4. Un lot invalide ne s'enregistre pas : le bouton est désactivé.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const employes = [
  { id: 'e1', first_name: 'Awa', last_name: 'Diallo', matricule: 'M001', is_active: true },
  { id: 'e2', first_name: 'Koffi', last_name: 'Mensah', matricule: 'M002', is_active: true },
  { id: 'e3', first_name: 'Fatou', last_name: 'Sow', matricule: 'M003', is_active: true },
]

// e2 est DÉJÀ couvert et chiffré : il doit être protégé par défaut.
const couvertures = [
  { employee_id: 'e2', prime_annuelle: '20000.00', part_employeur_pct: '85.00', nb_ayants_droit: 1, organisme: 'NSIA', police_reference: 'P-OLD', date_effet: null },
]

const mock = vi.hoisted(() => ({ enregistrerAmo: vi.fn() }))

vi.mock('../../lib/supabase', () => {
  const fab = (table) => {
    const r = { data: table === 'employees' ? employes : couvertures, error: null }
    const c = { select: () => c, eq: () => c, in: () => c, order: () => Promise.resolve(r), then: (f) => Promise.resolve(r).then(f) }
    return c
  }
  return { supabase: { from: (t) => fab(t) } }
})

vi.mock('../../services/simulateurPaieService', () => ({
  enregistrerAmo: (...a) => mock.enregistrerAmo(...a),
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: () => {} }),
}))

import CouvertureAmoEnMasse from '../CouvertureAmoEnMasse'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.enregistrerAmo.mockReset().mockResolvedValue({})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

const monter = async () => {
  await act(async () => { root.render(<CouvertureAmoEnMasse entrepriseId="ent-1" />) })
  await act(async () => { await Promise.resolve() })
}

const champ = (id) => host.querySelector(`#${id}`)
const parLabel = (label) => host.querySelector(`[aria-label="${label}"]`)

const changer = async (el, valeur) => {
  if (!el) throw new Error('champ introuvable')
  await act(async () => {
    const proto = el instanceof HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(valeur))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const boutonEnregistrer = () =>
  [...host.querySelectorAll('button')].find(b => /Enregistrer \d+ couverture/.test(b.textContent))

describe('1. Les valeurs communes s’écrivent sur tout le lot', () => {
  it('assureur et police saisis UNE fois arrivent sur chaque ligne', async () => {
    await monter()

    await changer(champ('masse-organisme'), 'NSIA')
    await changer(champ('masse-police'), 'POL-2026-01')
    await changer(champ('masse-date'), '2026-12-01')
    await changer(parLabel('Prime annuelle de Diallo Awa'), '16000')
    await changer(parLabel('Prime annuelle de Sow Fatou'), '25000')

    await act(async () => { boutonEnregistrer().click() })

    expect(mock.enregistrerAmo).toHaveBeenCalledTimes(2)
    const ids = mock.enregistrerAmo.mock.calls.map(c => c[0])
    expect(ids).toEqual(['e1', 'e3'])   // e2 protégé : absent

    for (const [, envoye] of mock.enregistrerAmo.mock.calls) {
      expect(envoye.organisme).toBe('NSIA')
      expect(envoye.police_reference).toBe('POL-2026-01')
      // ⚠️ 85 et non 80 : la part commune est DÉDUITE de la couverture déjà
      //    saisie (Koffi est à 85 %). C'est voulu — on propose l'usage de
      //    l'entreprise plutôt que le plancher légal, et l'écran laisse le
      //    champ modifiable. Un 80 en dur effacerait silencieusement une
      //    pratique réelle.
      expect(envoye.part_employeur_pct).toBe(85)
    }
  })

  it('l’assureur déduit de l’existant pré-remplit le champ', async () => {
    await monter()
    // e2 porte « NSIA » en base : la valeur la plus fréquente est NSIA.
    expect(champ('masse-organisme').value).toBe('NSIA')
    expect(champ('masse-police').value).toBe('P-OLD')
  })
})

describe('2. Une prime non saisie reste non saisie', () => {
  it('une ligne sans prime part à null, pas à 0 ni au tarif', async () => {
    await monter()

    await changer(champ('masse-date'), '2026-12-01')
    // On décoche Fatou pour ne garder qu'Awa, sans toucher à sa prime.
    const caseAwa = parLabel('Inclure Diallo Awa')
    expect(caseAwa.checked).toBe(true)
    await act(async () => {
      const autre = parLabel('Inclure Sow Fatou')
      autre.click()
    })

    await act(async () => { boutonEnregistrer().click() })

    expect(mock.enregistrerAmo).toHaveBeenCalledTimes(1)
    const [id, envoye] = mock.enregistrerAmo.mock.calls[0]
    expect(id).toBe('e1')
    expect(envoye.prime_annuelle).toBeNull()
    expect(envoye.prime_annuelle).not.toBe(0)
    expect(envoye.prime_annuelle).not.toBe(16000)
  })
})

describe('présentation de la saisie collective', () => {
  it('identifie les étapes et les cellules pour la lecture sur écran étroit', async () => {
    await monter()
    expect(texte()).toContain('Informations communes')
    expect(texte()).toContain('Salariés concernés')
    expect(host.querySelector('td[data-label="Salarié"]')).not.toBeNull()
    expect(champ('masse-date').getAttribute('aria-describedby')).toBe('amo-collectif-date-aide')
    expect(texte()).toContain('Ex. : 15/01/2025')
  })
})

describe('3. Une couverture déjà chiffrée est protégée', () => {
  it('elle n’est pas cochée, et son champ est désactivé', async () => {
    await monter()
    const caseKoffi = parLabel('Inclure Mensah Koffi')
    expect(caseKoffi.checked).toBe(false)
    expect(caseKoffi.disabled).toBe(true)
    expect(parLabel('Prime annuelle de Mensah Koffi').disabled).toBe(true)
  })

  it('la cocher « remplacer » la débloque ET annonce le remplacement', async () => {
    await monter()
    const remplace = [...host.querySelectorAll('input[type="checkbox"]')]
      .find(c => /Remplacer les couvertures/.test(c.parentElement.textContent))
    await act(async () => { remplace.click() })

    const caseKoffi = parLabel('Inclure Mensah Koffi')
    expect(caseKoffi.disabled).toBe(false)

    // On l'inclut et on met 16 000 : le remplacement doit être ANNONCÉ.
    await act(async () => { caseKoffi.click() })
    await changer(parLabel('Prime annuelle de Mensah Koffi'), '16000')

    expect(texte()).toMatch(/vont être REMPLACÉES/)
    expect(texte()).toMatch(/20.000 F → 16.000 F/)
  })
})

describe('4. Un lot invalide ne s’enregistre pas', () => {
  it('une part employeur à 70 % bloque le bouton et explique', async () => {
    await monter()
    await changer(champ('masse-part'), '70')

    const bouton = boutonEnregistrer()
    expect(bouton.disabled).toBe(true)
    expect(texte()).toMatch(/inférieure à 80/)

    await act(async () => { bouton.click() })
    expect(mock.enregistrerAmo).not.toHaveBeenCalled()
  })

  it('un ayant droit à 9 bloque le lot avec l’article 10 en clair', async () => {
    await monter()
    await changer(parLabel('Ayants droit de Diallo Awa'), '9')

    expect(boutonEnregistrer().disabled).toBe(true)
    expect(texte()).toMatch(/Ayants droit invalides/)
  })
})

describe('5. Le tarif de référence est proposé, pas imposé', () => {
  it('le bouton remplit la prime des lignes incluses', async () => {
    await monter()
    const bouton = [...host.querySelectorAll('button')]
      .find(b => /Appliquer le tarif de référence/.test(b.textContent))
    await act(async () => { bouton.click() })

    // Awa : 0 ayant droit → 16 000. Fatou : 0 → 16 000. Koffi protégé : vide.
    expect(parLabel('Prime annuelle de Diallo Awa').value).toBe('16000')
    expect(parLabel('Prime annuelle de Sow Fatou').value).toBe('16000')
    expect(parLabel('Prime annuelle de Mensah Koffi').value).toBe('')
    // Et rien n'a été écrit en base : c'est un remplissage d'écran.
    expect(mock.enregistrerAmo).not.toHaveBeenCalled()
  })

  it('les ayants droit changent le tarif proposé', async () => {
    await monter()
    await changer(parLabel('Ayants droit de Diallo Awa'), '2')
    const bouton = [...host.querySelectorAll('button')]
      .find(b => /Appliquer le tarif de référence/.test(b.textContent))
    await act(async () => { bouton.click() })

    // 16 000 + 2 × 9 000 = 34 000
    expect(parLabel('Prime annuelle de Diallo Awa').value).toBe('34000')
  })
})
