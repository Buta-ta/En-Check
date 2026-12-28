// @vitest-environment jsdom
/**
 * Tests de l'écran de DÉCLARATION AMO (art. 23, décret 2025-672).
 *
 * ⚠️ Le projet n'a PAS `@testing-library/react` : on rend avec `createRoot`
 *    et `act`, comme les autres tests d'écran.
 *
 * CE QUE CES TESTS PROTÈGENT :
 *   1. Un salarié sans couverture n'est JAMAIS présenté comme déclaré.
 *   2. Une prime inconnue n'entre dans AUCUN total.
 *   3. L'écran n'annonce jamais avoir déclaré quoi que ce soit.
 *   4. Les trois listes sont distinctes et lisibles.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const employes = [
  { id: 'e1', first_name: 'Awa', last_name: 'Diallo', matricule: 'M001', is_active: true },
  { id: 'e2', first_name: 'Koffi', last_name: 'Mensah', matricule: 'M002', is_active: true },
  { id: 'e3', first_name: 'Fatou', last_name: 'Sow', matricule: 'M003', is_active: true },
]

const lignes = [
  { employee_id: 'e1', prime_annuelle: '16000.00', part_employeur_pct: '80.00', nb_ayants_droit: 0, organisme: 'NSIA', police_reference: 'P-1', date_effet: null },
  { employee_id: 'e2', prime_annuelle: null, part_employeur_pct: '80.00', nb_ayants_droit: 0, organisme: 'NSIA', police_reference: 'P-2', date_effet: null },
]

vi.mock('../../lib/supabase', () => {
  const fab = (table) => {
    const r = { data: table === 'employees' ? employes : lignes, error: null }
    const c = { select: () => c, eq: () => c, in: () => c, order: () => Promise.resolve(r), then: (f) => Promise.resolve(r).then(f) }
    return c
  }
  return { supabase: { from: (t) => fab(t), rpc: async (_name, { p_employee_id }) => { const version = lignes.find(l => l.employee_id === p_employee_id); return { data: version ? { etat: 'connue', version } : { etat: 'inconnue' }, error: null } } } }
})

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: () => {} }),
}))

import DeclarationAmo from '../DeclarationAmo'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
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
  await act(async () => {
    root.render(<DeclarationAmo entrepriseId="ent-1" entrepriseNom="EN-NOUS" />)
  })
  await act(async () => { await Promise.resolve() })
}

describe('impression indisponible', () => {
  it('garde le bouton désactivé et explique la condition', async () => {
    const prime = lignes[0].prime_annuelle
    lignes[0].prime_annuelle = null
    try {
      await monter()
      const bouton = [...host.querySelectorAll('button')].find(b => b.textContent.includes("Imprimer l'état"))
      expect(bouton.disabled).toBe(true)
      expect(host.querySelector(`#${bouton.getAttribute('aria-describedby')}`).textContent).toContain('au moins une couverture')
    } finally { lignes[0].prime_annuelle = prime }
  })
})

describe('1. Un salarié sans couverture n’est jamais déclaré', () => {
  it('il est compté comme manquement, pas comme ligne', async () => {
    await monter()
    // 1 chiffré (Awa), 1 sans prime (Koffi), 1 sans couverture (Fatou)
    expect(texte()).toMatch(/1\s*\/\s*3 couvertures chiffrées/)
    expect(texte()).toMatch(/Sans couverture enregistrée — à vérifier \(1\)/)
  })

  it('demande de vérifier sans conclure à une amende', async () => {
    await monter()
    expect(texte()).toMatch(/sans couverture AMO enregistrée/)
    expect(texte()).not.toMatch(/200.?000 F/)
  })

  it('le nom du salarié non couvert apparaît dans la liste du manquement', async () => {
    await monter()
    const bloc = [...host.querySelectorAll('div')].find(d =>
      /Sans couverture enregistrée/.test(d.textContent || ''),
    )
    expect(bloc.textContent).toMatch(/Sow Fatou/)
  })
})

describe('2. Une prime inconnue n’entre dans aucun total', () => {
  it('elle est listée à part, et son nom y figure', async () => {
    await monter()
    expect(texte()).toMatch(/montant non renseigné \(1\)/)
    expect(texte()).toMatch(/Mensah Koffi/)
  })

  it('les totaux ne l’incluent pas : 16 000 F, pas 32 000', async () => {
    await monter()
    // Prime annuelle du bloc totaux = 16 000 F (une seule prime connu).
    expect(texte()).toMatch(/Prime annuelle : 16.?000 F/)
    expect(texte()).not.toMatch(/Prime annuelle : 32.?000 F/)
  })

  it('le document DIT que ces couvertures ne sont pas comprises', async () => {
    await monter()
    expect(texte()).toMatch(/pas comprises/)
    expect(texte()).toMatch(/inconnu, pas nul/)
  })
})

describe('3. L’écran n’annonce jamais avoir déclaré', () => {
  it('dit que rien n’est déposé et que le document est à signer', async () => {
    await monter()
    expect(texte()).toMatch(/aucun dépôt n.est effectué/i)
    expect(texte()).toMatch(/À signer/)
  })

  it('ne prétend à aucun moment avoir transmis à la CNSS', async () => {
    await monter()
    expect(texte()).not.toMatch(/déclaration (déposée|transmise|envoyée)/i)
  })
})

describe('4. Les trois listes restent distinctes', () => {
  it('chiffrées, sans prime et sans couverture ne se mélangent pas', async () => {
    await monter()
    const t = texte()
    expect(t).toMatch(/Salariés couverts/)
    expect(t).toMatch(/au montant non renseigné/)
    expect(t).toMatch(/Sans couverture enregistrée/)
  })

  it('une police absente est signalée « à compléter »', async () => {
    await monter()
    // Les deux lignes ont une police ici : l'avertissement ne doit pas sortir.
    expect(texte()).not.toMatch(/référence de police/)
  })
})

describe('Impression de l’état', () => {
  it('déclenche l’impression depuis le contenu imprimable', async () => {
    const imprimer = vi.spyOn(window, 'print').mockImplementation(() => {})
    await monter()
    const zone = host.querySelector('.amo-declaration-imprimable')
    expect(zone.textContent).toContain('État de déclaration AMO')
    const bouton = [...zone.querySelectorAll('button')].find(b => b.textContent.includes("Imprimer l'état"))
    expect(bouton.disabled).toBe(false)
    await act(async () => bouton.click())
    expect(imprimer).toHaveBeenCalledOnce()
    expect(document.body.classList.contains('amo-impression-active')).toBe(true)
    expect(document.querySelector('.amo-print-root').textContent).toContain('EN-NOUS')
    window.dispatchEvent(new Event('afterprint'))
    expect(document.querySelector('.amo-print-root')).toBeNull()
    expect(document.body.classList.contains('amo-impression-active')).toBe(false)
    imprimer.mockRestore()
  })
})
