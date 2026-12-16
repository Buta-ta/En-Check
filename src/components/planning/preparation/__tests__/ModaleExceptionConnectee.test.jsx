// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModaleExceptionConnectee from '../ModaleExceptionConnectee'
import { preparerSemaine, semaineVide } from '../semaine'

let node, root
const jour = '2027-01-05'
const rep = version => ({ data: { jour, date_minimale: '2027-01-04', version }, error: null })
const setValue = (el, value) => { const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })) }
const bouton = texte => [...node.querySelectorAll('button')].find(b => b.textContent.includes(texte))
const rendre = async props => act(async () => root.render(<ModaleExceptionConnectee enterpriseId="ent" employeeId="emp" jour={jour} onClose={vi.fn()} {...props} />))
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

describe('exception datée connectée', () => {
  it('demande un état explicite et enregistre uniquement le bon jour', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(null) : { data: 1, error: null }) }
    const close = vi.fn(), actualiser = vi.fn()
    await rendre({ client, onClose: close, onEnregistre: actualiser })
    await act(async () => bouton('Enregistrer').click())
    expect(node.querySelector('[role=alert]').textContent).toContain('Choisissez travaillé ou repos')
    expect(client.rpc).toHaveBeenCalledTimes(1)
    await act(async () => setValue(node.querySelector('select'), 'travail'))
    await act(async () => { setValue(node.querySelector('[aria-label="Début"]'), '09:00'); setValue(node.querySelector('[aria-label="Fin"]'), '18:00') })
    await act(async () => bouton('Enregistrer').click())
    const args = client.rpc.mock.calls[1][1]
    expect(args).toMatchObject({ p_enterprise: 'ent', p_employee: 'emp', p_effet: jour, p_portee: 'jour', p_attendu: null })
    expect(args.p_jours[1]).toMatchObject({ jour: 2, actif: true, debut: '09:00', fin: '18:00' })
    expect(args.p_jours.filter(j => j.actif)).toHaveLength(1)
    expect(close).toHaveBeenCalledOnce(); expect(actualiser).toHaveBeenCalledOnce()
  })
  it('propose la suppression avec la version existante, sans effacer la semaine', async () => {
    const jours = preparerSemaine(semaineVide()).jours
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep({ id: '9007199254740999', supprime: false, jours }) : { data: 1, error: null }) }
    await rendre({ client })
    await act(async () => bouton('Supprimer l’exception').click())
    expect(client.rpc).toHaveBeenLastCalledWith('encheck_exception_prototype_annuler', { p_enterprise: 'ent', p_employee: 'emp', p_jour: jour, p_attendu: '9007199254740999' })
  })
  it('réutilise la version de l’annulation pour une nouvelle décision', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep({ id: '17', supprime: true, jours: null }) : { data: 1, error: null }) }
    await rendre({ client }); expect(bouton('Supprimer l’exception')).toBeUndefined()
    await act(async () => setValue(node.querySelector('select'), 'repos'))
    await act(async () => bouton('Enregistrer').click())
    expect(client.rpc.mock.calls[1][1]).toMatchObject({ p_attendu: '17', p_portee: 'jour' })
  })
  it('évite une double écriture et ignore une ancienne réponse après changement de personne', async () => {
    let terminer
    const client = { rpc: vi.fn(nom => nom.endsWith('_editeur') ? Promise.resolve(rep(null)) : new Promise(resolve => { terminer = resolve })) }
    const close = vi.fn()
    await rendre({ client, onClose: close })
    await act(async () => setValue(node.querySelector('select'), 'repos'))
    await act(async () => { bouton('Enregistrer').click(); bouton('Enregistrer').click() })
    expect(client.rpc).toHaveBeenCalledTimes(2)
    await rendre({ client, employeeId: 'autre', onClose: close })
    expect(node.querySelector('select').disabled).toBe(false)
    await act(async () => terminer({ data: 1, error: null }))
    expect(close).not.toHaveBeenCalled()
    expect(node.querySelector('select').disabled).toBe(false)
  })
  it('ne permet pas de modifier le passé et reste ouverte après refus serveur', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? { ...rep(null), data: { jour, date_minimale: '2027-01-06', version: null } } : { data: null, error: true }) }
    await rendre({ client }); expect(node.textContent).toContain('Cette date ne peut pas être modifiée'); expect(bouton('Enregistrer')).toBeUndefined()
    await rendre({ client: { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(null) : { data: null, error: true }) } })
    await act(async () => setValue(node.querySelector('select'), 'repos'))
    await act(async () => bouton('Enregistrer').click())
    expect(node.querySelector('[role=alert]').textContent).toContain('Modification impossible')
  })
})
