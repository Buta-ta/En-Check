// @vitest-environment jsdom
/**
 * Tests de l'écran « Registre du personnel ».
 *
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *   1. LES MANQUES SONT DITS AVANT D'IMPRIMER, avec les noms. Un registre qui
 *      a l'air complet et qui ne l'est pas est plus dangereux qu'aucun.
 *   2. L'ÉCRAN N'EMPÊCHE PAS D'IMPRIMER un registre incomplet : le document
 *      reste exigible. Il refuse seulement un registre VIDE.
 *   3. LE TROU S'AFFICHE « non renseigné », jamais un tiret.
 *   4. L'ORDRE EST L'ANCIENNETÉ, y compris à l'écran.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const employes = [
  { id: '1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'ENN-0002', position: 'Comptable', contract_type: 'CDI', contract_end_date: null, cnps_number: '23536363', hire_date: '2026-09-24', is_active: true },
  { id: '2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'ENN-0001', position: null, contract_type: null, contract_end_date: null, cnps_number: null, hire_date: null, is_active: true },
  { id: '3', first_name: 'A', last_name: 'RECETTE', matricule: 'REC-0001', position: null, contract_type: null, contract_end_date: null, cnps_number: null, hire_date: null, is_active: true },
]

const mock = vi.hoisted(() => ({ telecharger: vi.fn(), vide: false }))

vi.mock('../../lib/supabase', () => {
  const fab = () => {
    const r = { data: mock.vide ? [] : employes, error: null }
    const c = { select: () => c, eq: () => c, order: () => Promise.resolve(r), then: (f) => Promise.resolve(r).then(f) }
    return c
  }
  return { supabase: { from: () => fab() } }
})

vi.mock('../../lib/registrePersonnelPdf', () => ({
  telechargerRegistrePdf: (...a) => mock.telecharger(...a),
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: () => {} }),
}))

import RegistrePersonnel from '../RegistrePersonnel'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.telecharger.mockReset()
  mock.vide = false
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
  await act(async () => { root.render(<RegistrePersonnel entrepriseId="e" entrepriseNom="EN-NOUS" />) })
  await act(async () => { await Promise.resolve() })
}

const boutonPdf = () => [...host.querySelectorAll('button')].find(b => /Télécharger le PDF/.test(b.textContent))

describe('1. Les manques sont dits avant d’imprimer', () => {
  it('compte les numéros CNPS et les contrats manquants, en nommant', async () => {
    await monter()
    expect(texte()).toMatch(/2 salarié\(s\) sans numéro de sécurité sociale/)
    expect(texte()).toMatch(/BAYLE Emma/)
    expect(texte()).toMatch(/2 salarié\(s\) sans type de contrat/)
  })

  it('rappelle OÙ corriger', async () => {
    await monter()
    expect(texte()).toMatch(/État civil et CNPS/)
  })

  it('dit que ces manques figurent aussi sur le PDF', async () => {
    await monter()
    expect(texte()).toMatch(/figurent aussi sur le PDF/)
  })
})

describe('liens vers les champs de la fiche', () => {
  it('cible le bon salarié même en présence de noms proches', async () => {
    const corriger = vi.fn()
    await act(async () => root.render(<RegistrePersonnel entrepriseId="e" onCorriger={corriger} />))
    for (const [label, champ] of [['Emploi', 'position'], ['Contrat', 'contract_type'], ['Date d’embauche', 'hire_date'], ['Numéro social', 'cnps_number']]) {
      const bouton = host.querySelector(`button[aria-label^="${label} non renseigné pour BAYLE Emma"]`)
      expect(bouton).toBeTruthy()
      await act(async () => bouton.click())
      expect(corriger).toHaveBeenLastCalledWith(expect.objectContaining({ id: '2' }), champ)
    }
  })
})

describe('2. Un registre incomplet s’imprime quand même', () => {
  it('le bouton n’est PAS désactivé par les manques', async () => {
    await monter()
    expect(boutonPdf().disabled).toBe(false)
  })

  it('le clic remet le registre à télécharger', async () => {
    await monter()
    await act(async () => { boutonPdf().click() })
    expect(mock.telecharger).toHaveBeenCalledTimes(1)
    const registre = mock.telecharger.mock.calls[0][0]
    expect(registre.entreprise).toBe('EN-NOUS')
    expect(registre.lignes).toHaveLength(3)
  })

  it('un registre VIDE ne s’imprime pas, et le dit', async () => {
    mock.vide = true
    await monter()
    expect(boutonPdf().disabled).toBe(true)
    expect(texte()).toMatch(/pas de registre à imprimer/)
  })
})

describe('3. Un trou s’affiche « non renseigné »', () => {
  it('jamais un tiret pour un numéro social absent', async () => {
    await monter()
    // ⚠️ Le tiret est LÉGITIME dans la colonne « Fin » : un CDI n'a pas de
    //    terme. On vérifie donc les colonnes concernées (contrat, embauche,
    //    CNPS), pas toute la ligne — un test trop large aurait interdit un
    //    usage correct.
    const lignes = [...host.querySelectorAll('tbody tr')]
    const emma = lignes.find(l => /BAYLE Emma/.test(l.textContent))
    const cellules = [...emma.querySelectorAll('td')].map(td => N(td.textContent))
    // 0=N° 1=Nom 2=Matricule 3=Emploi 4=Contrat 5=Embauche 6=Fin 7=CNPS
    expect(cellules[4]).toBe('non renseigné')
    expect(cellules[5]).toBe('non renseigné')
    expect(cellules[7]).toBe('non renseigné')
    expect(cellules[6]).toBe('—')  // Fin : légitimement vide pour un salarié en poste
  })
})

describe('4. L’ordre est l’ancienneté', () => {
  it('la première embauche est la première ligne', async () => {
    await monter()
    const lignes = [...host.querySelectorAll('tbody tr')]
    expect(lignes[0].textContent).toMatch(/BIYOKILA Hippo/)
    // Les sans-date viennent après, jamais en tête.
    expect(lignes[1].textContent).toMatch(/BAYLE Emma|RECETTE A/)
  })
})

describe('5. Les salariés partis', () => {
  it('la case existe et n’est pas cochée par défaut', async () => {
    await monter()
    const case_ = [...host.querySelectorAll('input[type="checkbox"]')]
      .find(c => /salariés partis/.test(c.parentElement.textContent))
    expect(case_).toBeTruthy()
    expect(case_.checked).toBe(false)
  })
})
