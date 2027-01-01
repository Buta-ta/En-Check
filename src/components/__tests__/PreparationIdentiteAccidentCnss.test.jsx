// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mock.rpc, from: mock.from } }))
import PreparationIdentiteAccidentCnss from '../PreparationIdentiteAccidentCnss'

let host, root
const entreprise = { id: 'e1', name: 'Ensemble', cnps_employeur: '001', cnss_employer_number: '001' }
const employes = {
  s1: { id: 's1', enterprise_id: 'e1', first_name: 'Awa', last_name: 'Test', date_of_birth: '1990-01-01' },
  s2: { id: 's2', enterprise_id: 'e1', first_name: 'Mina', last_name: 'Autre' },
}
function reponseTables(table) {
  const filtres = {}
  const requete = {
    select: vi.fn(() => requete),
    eq: vi.fn((cle, valeur) => { filtres[cle] = valeur; return requete }),
    maybeSingle: vi.fn(async () => ({ data: table === 'enterprises' ? entreprise : employes[filtres.id], error: null })),
  }
  return requete
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.rpc.mockReset().mockResolvedValue({ data: { can_read: true }, error: null })
  mock.from.mockReset().mockImplementation(reponseTables)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

async function render(employeeId = 's1') {
  await act(async () => root.render(<PreparationIdentiteAccidentCnss entrepriseId="e1" employeeId={employeeId} />))
}

describe('Lecture des identités pour la déclaration CNSS', () => {
  it('lit après autorisation et distingue les champs connus et vides', async () => {
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('1990-01-01'))
    expect(mock.rpc).toHaveBeenCalledWith('encheck_hr_profile_read', { p_enterprise: 'e1', p_employee: null })
    expect(host.textContent).toContain('001')
    expect(host.textContent).toContain('à confirmer')
    expect(host.textContent).toContain('Non renseigné dans la fiche')
    expect(host.textContent).toContain('Vérifiez les champs préremplis')
    expect(host.textContent).toContain('Télécharger le PDF CNSS')
  })

  it('préremplit les champs et permet une correction pour la déclaration', async () => {
    await render()
    await vi.waitFor(() => expect(host.querySelector('input')?.value).toBe('Ensemble'))
    const champ = [...host.querySelectorAll('label')].find(label => label.textContent.startsWith('Employeur')).querySelector('input')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(champ, 'Autre nom')
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(champ.value).toBe('Autre nom')
    expect(host.textContent).toContain('Employeur : Autre nom [saisi pour cette déclaration]')
    expect(entreprise.name).toBe('Ensemble')
  })

  it('ne lit aucune fiche si le droit est refusé', async () => {
    mock.rpc.mockResolvedValue({ data: { can_read: false }, error: null })
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('indisponibles avec vos droits'))
    expect(mock.from).not.toHaveBeenCalled()
  })

  it('ne prend pas une erreur de droits pour une fiche vide', async () => {
    mock.rpc.mockRejectedValue(new Error('indisponible'))
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('Lecture des fiches impossible'))
    expect(mock.from).not.toHaveBeenCalled()
  })

  it('ne montre pas les données précédentes après changement de salarié', async () => {
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('1990-01-01'))
    let finir
    mock.rpc.mockImplementationOnce(() => new Promise(resolve => { finir = resolve }))
    await render('s2')
    expect(host.textContent).not.toContain('1990-01-01')
    expect(host.textContent).toContain('Lecture des fiches')
    await act(async () => finir({ data: { can_read: true }, error: null }))
    await vi.waitFor(() => expect(host.textContent).toContain('Mina'))
    expect(host.textContent).not.toContain('1990-01-01')
  })

  it('ne conserve pas les compléments du brouillon lors du changement de salarié', async () => {
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('1990-01-01'))
    const textarea = [...host.querySelectorAll('label')].find(label => label.textContent.includes('Nature des lésions')).querySelector('textarea')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Information médicale')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(textarea.value).toBe('Information médicale')
    await render('s2')
    await vi.waitFor(() => expect(host.textContent).toContain('Mina'))
    const nouveau = [...host.querySelectorAll('label')].find(label => label.textContent.includes('Nature des lésions')).querySelector('textarea')
    expect(nouveau.value).toBe('')
    expect(host.textContent).not.toContain('Information médicale')
  })

  it('ignore une autorisation tardive pour le salarié précédent', async () => {
    let finir
    mock.rpc.mockImplementationOnce(() => new Promise(resolve => { finir = resolve }))
    await render('s1')
    await render('s2')
    await vi.waitFor(() => expect(host.textContent).toContain('Mina'))
    await act(async () => finir({ data: { can_read: true }, error: null }))
    expect(host.textContent).toContain('Mina')
    expect(host.textContent).not.toContain('1990-01-01')
    expect(mock.from).toHaveBeenCalledTimes(2)
  })

  it('distingue une lecture de salarié refusée d’une valeur manquante', async () => {
    mock.from.mockImplementation(table => {
      const query = reponseTables(table)
      if (table === 'employees') query.maybeSingle = vi.fn(async () => ({ data: null, error: { message: 'interdit' } }))
      return query
    })
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain('Lecture indisponible'))
    expect(host.textContent).not.toContain('1990-01-01')
  })
})
