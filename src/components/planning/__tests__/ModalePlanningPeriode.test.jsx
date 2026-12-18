// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModalePlanningPeriode from '../ModalePlanningPeriode'

let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
function change(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
}
async function submit() { await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) }
async function render(props = {}) {
  const client = { rpc: vi.fn().mockImplementation(name => Promise.resolve(name.endsWith('_lire')
    ? { data: { enterprise_id: 'ent', date_minimale: '2028-01-01', lignes: [] }, error: null }
    : { data: 2, error: null })) }
  await act(async () => root.render(<ModalePlanningPeriode client={client} enterpriseId="ent" employeeId="emp" nomCible="Employé" dateInitiale="2028-02-29" onClose={vi.fn()} {...props} />))
  return client
}

describe('modale de période préparatoire', () => {
  it('enregistre uniquement les jours choisis, avec horaires distincts et repos', async () => {
    const fermer = vi.fn()
    const client = await render({ onClose: fermer })
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
    await act(async () => { change(node.querySelector('[aria-label="Action 2028-02-28"]'), 'travaille'); change(node.querySelector('[aria-label="Action 2028-02-29"]'), 'repos') })
    await act(async () => { change(node.querySelector('[aria-label="Début 2028-02-28"]'), '08:00'); change(node.querySelector('[aria-label="Fin 2028-02-28"]'), '17:00') })
    await submit()
    expect(client.rpc).toHaveBeenCalledTimes(1)
    expect(node.querySelector('[role="alert"]').textContent).toContain('précisez si une pause')
    await act(async () => change(node.querySelector('[aria-label="Pause 2028-02-28"]'), 'false'))
    await submit()
    expect(client.rpc).toHaveBeenCalledTimes(2)
    expect(client.rpc.mock.calls[1][1].p_jours).toEqual([
      { jour: '2028-02-28', actif: true, debut: '08:00', fin: '17:00', pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: false, revision: null },
      { jour: '2028-02-29', actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: false, revision: null },
    ])
    expect(fermer).toHaveBeenCalledOnce()
  })
  it('applique seulement deux jours différents en vue mensuelle générale', async () => {
    const client = await render({ employeeId:null })
    await act(async () => node.querySelectorAll('input[type="radio"]')[1].click())
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(29)
    await act(async () => { change(node.querySelector('[aria-label="Action 2028-02-02"]'),'travaille'); change(node.querySelector('[aria-label="Action 2028-02-20"]'),'travaille') })
    await act(async () => {
      for (const [jour,debut,fin] of [['2028-02-02','08:00','16:00'],['2028-02-20','10:00','19:00']]) {
        change(node.querySelector(`[aria-label="Début ${jour}"]`),debut); change(node.querySelector(`[aria-label="Fin ${jour}"]`),fin); change(node.querySelector(`[aria-label="Pause ${jour}"]`),'false')
      }
    })
    await submit()
    const args = client.rpc.mock.calls.find(([nom]) => nom.endsWith('_ecrire'))[1]
    expect(args.p_employee).toBeNull()
    expect(args.p_jours.map(c => [c.jour,c.debut,c.fin])).toEqual([['2028-02-02','08:00','16:00'],['2028-02-20','10:00','19:00']])
  })
  it('propose à un employé de reprendre l’horaire général pour un jour choisi', async () => {
    const client = { rpc: vi.fn().mockImplementation(name => Promise.resolve(name.endsWith('_lire')
      ? { data: { enterprise_id: 'ent', date_minimale: '2028-01-01', lignes: [] }, error: null }
      : { data: 1, error: null })) }
    await render({ client })
    await act(async () => change(node.querySelector('[aria-label="Action 2028-02-28"]'), 'general'))
    await submit()
    expect(client.rpc.mock.calls[1][1].p_jours).toEqual([
      { jour: '2028-02-28', actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: true, revision: null },
    ])
  })
  it('demande et transmet un motif pour aujourd’hui et le passé', async () => {
    const client = { rpc:vi.fn().mockImplementation(nom => Promise.resolve(nom.endsWith('_lire')
      ? { data:{ enterprise_id:'ent', date_minimale:'2028-03-01', lignes:[] }, error:null } : { data:1,error:null })) }
    await render({ client })
    await act(async () => change(node.querySelector('[aria-label="Action 2028-02-28"]'),'repos'))
    await submit()
    expect(node.querySelector('[role="alert"]').textContent).toContain('motif')
    expect(client.rpc).toHaveBeenCalledTimes(1)
    await act(async () => change(node.querySelector('[aria-label="Motif de correction"]'),'Rectification'))
    await submit()
    expect(client.rpc.mock.calls[1][1].p_motif).toBe('Rectification')
  })
  it('protège les modifications non enregistrées à la fermeture et au changement de période', async () => {
    const fermer = vi.fn(); const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      const client = await render({ onClose: fermer })
      await act(async () => change(node.querySelector('[aria-label="Action 2028-02-28"]'), 'repos'))
      await act(async () => node.querySelector('[aria-label="Fermer"]').click())
      expect(fermer).not.toHaveBeenCalled()
      await act(async () => node.querySelectorAll('input[type="radio"]')[1].click())
      expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
      expect(client.rpc).toHaveBeenCalledOnce()
      confirmer.mockReturnValue(true)
      await act(async () => node.querySelector('[aria-label="Fermer"]').click())
      expect(fermer).toHaveBeenCalledOnce()
    } finally { confirmer.mockRestore() }
  })
  it('ne permet pas de sauvegarder si la lecture échoue', async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ error: { message: 'refus' } }) }
    await render({ client })
    expect(node.querySelector('[role="alert"]').textContent).toContain('Impossible de charger')
    expect(node.querySelector('button[type="submit"]').disabled).toBe(true)
    await submit()
    expect(client.rpc).toHaveBeenCalledOnce()
  })
  it('copie les horaires seulement sur les jours choisis comme travaillés', async () => {
    await render()
    await act(async () => { change(node.querySelector('[aria-label="Action 2028-02-28"]'), 'travaille'); change(node.querySelector('[aria-label="Action 2028-03-01"]'), 'travaille') })
    await act(async () => { change(node.querySelector('[aria-label="Début 2028-02-28"]'), '22:00'); change(node.querySelector('[aria-label="Fin 2028-02-28"]'), '06:00'); change(node.querySelector('[aria-label="Pause 2028-02-28"]'), 'false') })
    await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent.includes('Copier les heures')).click())
    expect(node.querySelector('[aria-label="Début 2028-03-01"]').value).toBe('22:00')
    expect(node.querySelector('[aria-label="Fin 2028-03-01"]').value).toBe('06:00')
    expect(node.querySelector('[aria-label="Pause 2028-03-01"]').value).toBe('false')
    expect(node.querySelector('[aria-label="Action 2028-02-29"]').value).toBe('conserver')
  })
})
