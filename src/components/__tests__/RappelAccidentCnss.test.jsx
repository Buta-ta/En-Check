// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InformationAccidentCnss from '../InformationAccidentCnss'
import RappelAccidentCnss from '../RappelAccidentCnss'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
const changer = (element, valeur) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set
  act(() => { setter.call(element, valeur); element.dispatchEvent(new Event('change', { bubbles: true })) })
}
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container) })
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks() })

describe('Information et rappel accident Bénin', () => {
  it('affiche le texte, la source CNSS et se ferme à la confirmation', () => {
    act(() => root.render(<InformationAccidentCnss entreprise="Exemple" />))
    expect(document.body.textContent).toContain('Assurez les premiers soins')
    expect(document.querySelector('a').href).toContain('cnss.bj/wp-content/')
    act(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('J’ai compris')).click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
  it('ouvre uniquement un événement générique après choix, sans modifier le registre', () => {
    const ouvrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    act(() => root.render(<RappelAccidentCnss entreprise="Exemple" accidents={[{ id: 'a1', employee_id: 's1', survenu_le: '2025-01-01T10:00:00Z' }]} salaries={[{ id: 's1', first_name: 'Alice', last_name: 'Test' }]} onClose={() => {}} />))
    const selects = document.querySelectorAll('select')
    changer(selects[0], 'a1'); act(() => { document.querySelector('input[value="cnss"]').click(); document.querySelector('input[value="inspection"]').click() })
    changer(document.querySelector('input[type="datetime-local"]'), '2099-05-08T11:30')
    expect([...document.querySelectorAll('.acc-rappel-canaux input[type="checkbox"]')].map(x => x.disabled)).toEqual([true, true, false])
    act(() => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(ouvrir).toHaveBeenCalledTimes(1)
    const url = new URL(ouvrir.mock.calls[0][0])
    expect(url.hostname).toBe('calendar.google.com')
    expect(url.searchParams.get('text')).toContain('CNSS et inspection')
    expect(url.searchParams.get('dates')).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/)
    expect(decodeURIComponent(url.href)).not.toMatch(/Alice|Test|a1|Exemple/)
    expect(document.body.textContent).toContain('date réelle de dépôt')
  })
  it('programme seulement les canaux autorisés et confirme séparément de Google', async () => {
    const api = { rpc: vi.fn().mockImplementation(name => Promise.resolve(name === 'prototype_rappel_capacites' ? { data: [{ email: true, push: false }], error: null } : { data: 'r1', error: null })) }
    const ouvrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    await act(async () => root.render(<RappelAccidentCnss entrepriseId="ent1" api={api} accidents={[{ id: 'a1' }]} salaries={[]} onClose={() => {}} />))
    changer(document.querySelector('select'), 'a1')
    act(() => { document.querySelector('input[value="cnss"]').click(); document.querySelector('input[aria-label="Google Agenda"]').click(); document.querySelector('input[aria-label="E-mail En-Check"]').click() })
    changer(document.querySelector('input[type="datetime-local"]'), '2099-05-08T11:30')
    await act(async () => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(ouvrir).not.toHaveBeenCalled()
    expect(api.rpc).toHaveBeenCalledWith('prototype_rappel_creer', expect.objectContaining({ p_accident: 'a1', p_entreprise: 'ent1', p_email: true, p_push: false, p_demarche: 'cnss' }))
    expect([...document.querySelectorAll('[role="status"]')].some(e => e.textContent.includes('programmé'))).toBe(true)
  })
  it('ferme les canaux si la vérification échoue', async () => {
    const api = { rpc: vi.fn().mockRejectedValue(new Error('réseau')) }
    await act(async () => root.render(<RappelAccidentCnss entrepriseId="ent1" api={api} accidents={[]} salaries={[]} onClose={() => {}} />))
    expect(document.querySelector('input[aria-label="E-mail En-Check"]').disabled).toBe(true)
    expect(document.querySelector('input[aria-label="Notification push En-Check"]').disabled).toBe(true)
  })
  it('refuse une date passée et ne crée aucun événement', () => {
    const ouvrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    act(() => root.render(<RappelAccidentCnss accidents={[{ id: 'a1' }]} salaries={[]} onClose={() => {}} />))
    const selects = document.querySelectorAll('select')
    changer(selects[0], 'a1'); act(() => document.querySelector('input[value="cnss"]').click())
    changer(document.querySelector('input[type="datetime-local"]'), '2000-01-01T10:00')
    act(() => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(ouvrir).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]').textContent).toContain('date future')
  })
})
