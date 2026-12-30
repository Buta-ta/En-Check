// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ updates: [], filters: [], result: { id: 'ent-1' }, errors: [] }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: msg => m.errors.push(msg) } }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => {
  const q = { update: payload => { m.updates.push(payload); return q }, eq: (a, b) => { m.filters.push([a, b]); return q }, is: (a, b) => { m.filters.push([a, b]); return q }, select: () => q, maybeSingle: () => Promise.resolve({ data: m.result, error: null }), then: resolve => Promise.resolve({ data: null, error: null }).then(resolve) }
  return q
} } }))
vi.mock('../CouvertureAmoEnMasse', () => ({ default: ({ entrepriseId }) => <div>Gestion collective : {entrepriseId}</div> }))
import FicheEmployeurModal from '../FicheEmployeurModal'
let root, node
const ent = { id: 'ent-1', name: 'Exemple', country_code: 'BJ', cnps_employeur: '111', cnss_employer_number: '222' }
const btn = txt => [...node.querySelectorAll('button')].find(x => x.textContent.includes(txt))
async function click(txt) { const b = btn(txt); expect(b).toBeTruthy(); await act(async () => b.click()) }
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; m.updates = []; m.filters = []; m.errors = []; m.result = { id: 'ent-1' }; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
async function mount(e = ent) { await act(async () => root.render(<FicheEmployeurModal entreprise={e} onClose={vi.fn()} onSaved={vi.fn()} />)) }

describe('fiche employeur : conflit CNSS', () => {
  it('ouvre la gestion collective AMO pour l’entreprise béninoise', async () => {
    await mount(); await click('AMO salariés')
    expect(node.textContent).toContain('Gestion collective : ent-1')
    expect(node.textContent).toContain('versions datées')
    expect(node.textContent).toContain('première observation peuvent être inconnues')
    expect(node.textContent).not.toContain('n’est pas encore conservé')
    expect(btn('Enregistrer l’employeur')).toBeUndefined()
  })

  it('montre le conflit et ne réécrit pas automatiquement le numéro historique', async () => {
    await mount(); await click('Légal Bénin')
    expect(node.textContent).toContain('numéro historique différent existe : 222')
    await click('Enregistrer')
    expect(m.updates[0]).not.toHaveProperty('cnss_employer_number')
  })
  it('corrige les deux valeurs seulement après confirmation explicite, avec contrôle concurrent', async () => {
    await mount(); await click('Légal Bénin')
    const checkbox = node.querySelector('input[type=checkbox]')
    expect(checkbox).toBeTruthy()
    await act(async () => checkbox.click()); await click('Enregistrer')
    expect(m.updates[0]).toMatchObject({ cnss_employer_number: '111', cnps_employeur: '111' })
    expect(m.filters).toContainEqual(['cnss_employer_number', '222'])
    expect(m.filters).toContainEqual(['cnps_employeur', '111'])
  })
  it('refuse un nouveau numéro différent sans confirmation', async () => {
    await mount(); await click('Légal Bénin')
    const input = [...node.querySelectorAll('input')].find(x => x.value === '111')
    expect(input).toBeTruthy()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '333')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Enregistrer')
    expect(m.updates).toHaveLength(0)
    expect(m.errors.join()).toContain('Confirmez la correction')
  })
  it('signale un conflit concurrent au lieu de déclarer la sauvegarde réussie', async () => {
    m.result = null
    await mount(); await click('Légal Bénin')
    await act(async () => node.querySelector('input[type=checkbox]').click()); await click('Enregistrer')
    expect(m.errors.join()).toContain('Les numéros ont changé')
  })
  it('regroupe les identifiants et la forme juridique dans Légal Bénin', async () => {
    await mount({ ...ent, forme_juridique: 'Ancienne forme' })
    expect(node.textContent).toContain('Les informations légales sont regroupées')
    expect(node.textContent).not.toContain('CNPS employeur *')
    await click('Légal Bénin')
    expect(node.textContent).toContain('CNSS employeur')
    const select = [...node.querySelectorAll('select')].find(x => x.value === 'Ancienne forme')
    expect(select).toBeTruthy()
    expect([...select.options].some(o => o.value === 'Ancienne forme')).toBe(true)
  })
  it('protège aussi une sauvegarde sans réconciliation contre les modifications concurrentes', async () => {
    m.result = null
    await mount({ ...ent, cnss_employer_number: '111' }); await click('Enregistrer')
    expect(m.filters).toContainEqual(['cnss_employer_number', '111'])
    expect(m.filters).toContainEqual(['cnps_employeur', '111'])
    expect(m.errors.join()).toContain('Les numéros ont changé')
  })
  it('refuse de deviner une valeur historique non chargée', async () => {
    const partielle = { ...ent }; delete partielle.cnss_employer_number
    await mount(partielle); await click('Enregistrer')
    expect(m.updates).toHaveLength(0)
    expect(m.errors.join()).toContain('numéros CNSS n’ont pas pu être vérifiés')
  })
  it('ne propose pas de réconciliation Bénin pour un autre pays', async () => {
    await mount({ ...ent, country_code: 'CG' })
    expect(node.textContent).not.toContain('Légal Bénin')
    expect(node.textContent).not.toContain('numéro historique différent')
  })
})


describe('secteur d’activité', () => {
  it('ouvre les exemples au focus et enregistre le choix', async () => {
    await mount()
    const input = node.querySelector('#fiche-employeur-secteur')
    expect(input.placeholder).toContain('commerce')
    await act(async () => input.focus())
    expect(node.textContent).toContain('Exemples de secteurs')
    await click('Presse')
    expect(input.value).toBe('Presse')
    expect(node.textContent).not.toContain('Exemples de secteurs')
    await click('Enregistrer')
    expect(m.updates[0].sector).toBe('Presse')
  })
  it('conserve un secteur existant sans l’écraser si non modifié', async () => {
    await mount({ ...ent, sector: 'Métier spécifique' })
    expect(node.querySelector('#fiche-employeur-secteur').value).toBe('Métier spécifique')
    await click('Enregistrer')
    expect(m.updates[0]).not.toHaveProperty('sector')
  })
  it('accepte une saisie libre', async () => {
    await mount({ ...ent, sector: 'Presse' })
    const input = node.querySelector('#fiche-employeur-secteur')
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '  Activité spécialisée  '); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await click('Enregistrer')
    expect(m.updates[0].sector).toBe('Activité spécialisée')
  })
  it('enregistre l’effacement explicite du secteur', async () => {
    await mount({ ...ent, sector: 'Presse' })
    const input = node.querySelector('#fiche-employeur-secteur')
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await click('Enregistrer')
    expect(m.updates[0].sector).toBeNull()
  })
})
