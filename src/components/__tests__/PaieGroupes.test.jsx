// @vitest-environment jsdom
/**
 * L'ÉCRAN « GROUPES DE SOCIÉTÉS », RENDU POUR DE VRAI.
 *
 * ⚠️ Le projet n'a pas `@testing-library/react` : on rend avec `createRoot` et
 *    `act`, comme les autres tests d'écran. Pas de dépendance ajoutée.
 *
 * CE QUE CES TESTS TIENNENT — dans l'ordre du danger :
 *
 *   1. ON NE PROPOSE PAS UNE SYNTHÈSE INTERDITE. Si `administre_tout` est
 *      faux, l'écran doit le dire AVANT le clic et ne pas appeler la base.
 *      Un refus après clic laisse croire à une panne, pas à un droit absent.
 *
 *   2. DEUX DEVISES NE SONT PAS ADDITIONNÉES. Un total unique sur XOF + NGN
 *      serait faux et crédible.
 *
 *   3. UN GROUPE NE TOUCHE PAS À LA PAYS. L'écran dit que le pays est par
 *      société (décision du 9/12) ; il n'affiche jamais un « pays du groupe ».
 *
 *   4. LE REFUS DE LA BASE EST MONTRÉ TEL QUEL. C'est lui qui nomme la
 *      société et la raison ; le reformuler perdrait les deux.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('../../lib/db', () => ({ db: () => ({ rpc }) }))

vi.mock('react-hot-toast', () => {
  const fn = vi.fn()
  fn.success = vi.fn()
  fn.error = vi.fn()
  return { default: fn }
})

import toast from 'react-hot-toast'
import PaieGroupes from '../PaieGroupes'

const entreprises = [
  { id: 'e-alpha', name: 'Alpha SARL', country_code: 'BJ', currency: 'XOF', groupe_id: 'g1' },
  { id: 'e-beta', name: 'Beta SA', country_code: 'SN', currency: 'XOF', groupe_id: 'g1' },
  { id: 'e-gamma', name: 'Gamma Ltd', country_code: 'NG', currency: 'NGN', groupe_id: null },
]

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  rpc.mockReset()
  toast.error.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const NORMALISER = (t) => t.replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => NORMALISER(host.textContent || '')

const monter = async (props = {}) => {
  await act(async () => {
    root.render(
      <PaieGroupes
        entreprises={entreprises}
        entrepriseCouranteId="e-alpha"
        darkMode={false}
        onChange={() => {}}
        {...props}
      />,
    )
  })
  await act(async () => { await Promise.resolve() })
}

const bouton = (motif) => [...host.querySelectorAll('button')].filter(b => motif.test(b.textContent))

it('affiche le groupe et ses sociétés rattachées', async () => {
  rpc.mockResolvedValue({
    data: [{ groupe_id: 'g1', nom: 'Groupe Mayele', societes: 2, administre_tout: true, devise_consolidation: 'XOF', pays_rattachement: null }],
    error: null,
  })
  await monter()
  const t = texte()
  expect(t).toContain('Groupe Mayele')
  expect(t).toContain('Alpha SARL')
  expect(t).toContain('2 sociétés')
  //  ⚠️ Le pays est PAR SOCIÉTÉ (BJ, SN), jamais un pays de groupe.
  expect(t).toContain('BJ')
  expect(t).toContain('SN')
})

it('administre_tout = false : l’écran DIT pourquoi et n’appelle PAS la synthèse', async () => {
  rpc.mockResolvedValue({
    data: [{ groupe_id: 'g1', nom: 'Groupe Mayele', societes: 3, administre_tout: false, devise_consolidation: null, pays_rattachement: null }],
    error: null,
  })
  await monter()

  //  ⚠️ Le bouton annonce déjà que ce ne sera pas possible : pas de
  //     « Voir la synthèse » qui mène à un refus.
  expect(bouton(/Synthèse indisponible/)).toHaveLength(1)

  await act(async () => { bouton(/Synthèse indisponible/)[0].dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await Promise.resolve() })

  expect(texte()).toMatch(/n’administrez pas toutes les sociétés/)
  expect(texte()).toMatch(/total partiel/)
  //  La seule requête faite est la LISTE : aucune synthèse tentée.
  expect(rpc.mock.calls.map(c => c[0])).toEqual(['encheck_groupes_accessibles'])
})

it('deux devises : deux totaux, aucune addition', async () => {
  rpc.mockImplementation(async (nom) => {
    if (nom === 'encheck_groupes_accessibles') {
      return {
        data: [{ groupe_id: 'g1', nom: 'Groupe Mayele', societes: 2, administre_tout: true, devise_consolidation: null, pays_rattachement: null }],
        error: null,
      }
    }
    return {
      data: [
        { entreprise_id: 'e-alpha', entreprise: 'Alpha SARL', pays: 'BJ', devise: 'XOF', effectif: 5, masse_salariale_brute: 1000000, cotisations_salariales: 36000, cotisations_patronales: 154000, cout_employeur: 1154000 },
        { entreprise_id: 'e-gamma', entreprise: 'Gamma Ltd', pays: 'NG', devise: 'NGN', effectif: 2, masse_salariale_brute: 2000000, cotisations_salariales: 70000, cotisations_patronales: 300000, cout_employeur: 2300000 },
      ],
      error: null,
    }
  })
  await monter()
  await act(async () => { bouton(/Voir la synthèse/)[0].dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await Promise.resolve() })

  const t = texte()
  expect(t).toContain('TOTAL XOF')
  expect(t).toContain('TOTAL NGN')
  //  ⚠️ AUCUN total unique : 1 154 000 + 2 300 000 ferait un chiffre
  //     qui n'existe dans aucune monnaie.
  expect(t).not.toMatch(/TOTAL GROUPE/)
  expect(t).toMatch(/ne sont pas additionnés/)
})

it('une société d’un autre groupe est proposée avec sa raison, pas en silence', async () => {
  rpc.mockResolvedValue({
    data: [{ groupe_id: 'g1', nom: 'Groupe Mayele', societes: 2, administre_tout: true, devise_consolidation: 'XOF', pays_rattachement: null }],
    error: null,
  })
  await monter()
  //  Toutes les sociétés sont listées, avec « Détacher » pour les membres et
  //  « Rattacher » pour les autres.
  expect(bouton(/Détacher/)).toHaveLength(2)
  expect(bouton(/^.*Rattacher$/)).toHaveLength(1)
})

it('le refus de la base est affiché tel quel : il nomme la société', async () => {
  rpc.mockImplementation(async (nom) => {
    if (nom === 'encheck_groupes_accessibles') {
      return { data: [{ groupe_id: 'g1', nom: 'Groupe Mayele', societes: 2, administre_tout: true, devise_consolidation: 'XOF' }], error: null }
    }
    return {
      error: { message: 'La société « Gamma Ltd » tient sa paie en NGN alors que le groupe consolide en XOF : la synthèse ne les additionnera pas.' },
    }
  })
  await monter()
  await act(async () => { bouton(/Rattacher/)[0].dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await Promise.resolve() })

  expect(toast.error).toHaveBeenCalled()
  expect(toast.error.mock.calls[0][0]).toContain('Gamma Ltd')
  expect(toast.error.mock.calls[0][0]).toContain('NGN')
})

it('dit qu’un groupe ne change aucune règle de paie', async () => {
  rpc.mockResolvedValue({ data: [], error: null })
  await monter()
  expect(texte()).toMatch(/ne change aucune règle de paie/)
  expect(texte()).toMatch(/aucun pays/i)
})
