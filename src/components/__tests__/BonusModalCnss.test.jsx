// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('../../services/paiementBulletins', () => ({ MOYENS_PAIEMENT: [] }))
vi.mock('../PaieDrawer', () => ({ default: ({ children }) => <div>{children}</div> }))
import { BonusModal, AllowanceModal } from '../BulletinModales'

let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const changer = (id, value) => act(() => {
  const el = host.querySelector(id)
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const monter = (isBenin, onSave) => act(() => root.render(<BonusModal isBenin={isBenin} onSave={onSave} onClose={() => {}} saving={false} defaultEmployeeId="s" currency="XOF" employees={[{ id: 's', first_name: 'Test' }]} allowanceTypes={[]} />))
describe('classement facultatif des primes CNSS', () => {
  it('impose des dates pour un rappel et transmet sa qualification', () => {
    const save = vi.fn(); monter(true, save)
    changer('#bonus-nom', 'Rappel'); changer('#bonus-montant', '1000'); changer('#bonus-rubrique-cnss', 'rappel')
    const ajouter = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Ajouter') && !b.textContent.includes('période'))
    expect(ajouter.disabled).toBe(true)
    changer('#rappel-debut-0', '2026-02-01'); changer('#rappel-fin-0', '2026-02-28')
    expect(ajouter.disabled).toBe(false); act(() => ajouter.click())
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ cnss_rubrique: 'rappel', cnss_periodes_rappel: [{ debut: '2026-02-01', fin: '2026-02-28' }] }))
  })
  it('ne rajoute aucun champ CNSS hors Bénin', () => {
    const save = vi.fn(); monter(false, save)
    expect(host.querySelector('#bonus-rubrique-cnss')).toBeNull()
    changer('#bonus-nom', 'Prime'); changer('#bonus-montant', '1000')
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Ajouter')).click())
    expect(save.mock.calls[0][0]).not.toHaveProperty('cnss_rubrique')
  })
})


describe('qualification des primes récurrentes', () => {
  const prime = { id: 'p1', employee_id: 's', allowance_type_id: '', custom_name: 'Prime', calculation_type: 'fixed', amount: 1000, percentage: 0, cnss_rubrique: null, is_taxable: true, is_subject_to_contributions: true, start_date: '2026-01-01', end_date: null }
  const ouvrir = (isBenin, onSave) => act(() => root.render(<AllowanceModal allowance={prime} isBenin={isBenin} onSave={onSave} onClose={() => {}} saving={false} currency="XOF" employees={[{ id: 's', first_name: 'Test' }]} allowanceTypes={[]} />))
  it('conserve un choix explicite et ne propose pas de rappel récurrent sans période', () => {
    const save = vi.fn(); ouvrir(true, save)
    const select = host.querySelector('#prime-recurrente-cnss')
    expect(select.value).toBe('')
    expect([...select.options].some(o => o.value === 'rappel')).toBe(false)
    changer('#prime-recurrente-cnss', 'autres')
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', cnss_rubrique: 'autres', cnss_rubrique_initiale: null }))
  })
  it('ne rajoute pas la saisie pour une autre entreprise', () => {
    const save = vi.fn(); ouvrir(false, save)
    expect(host.querySelector('#prime-recurrente-cnss')).toBeNull()
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    expect(save.mock.calls[0][0]).not.toHaveProperty('cnss_rubrique')
  })
})
