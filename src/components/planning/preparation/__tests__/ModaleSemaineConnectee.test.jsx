// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModaleSemaineConnectee from '../ModaleSemaineConnectee'
import { preparerSemaine, semaineVide } from '../semaine'

let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
const jours = preparerSemaine(semaineVide()).jours
const rep = version => ({ data: { date_minimale: '2027-01-05', version }, error: null })
const version = { id: '9007199254740999', effet_le: '2027-01-04', mode: 'personnel', jours, modele_id: null }
const change = (el, valeur) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valeur); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
const rendre = async props => { await act(async () => root.render(<ModaleSemaineConnectee enterpriseId="ent" employeeId="emp" onClose={vi.fn()} {...props} />)) }
const soumettre = async () => { await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) }

describe('modale versionnée raccordée au contrat préparatoire', () => {
  it('lit puis sauvegarde la bonne version sans toucher aux anciennes tables', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(version) : { data: 1, error: null }), from: vi.fn() }
    const close = vi.fn(), enregistre = vi.fn()
    await rendre({ client, onClose: close, onEnregistre: enregistre })
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
    expect(node.textContent).toContain('Les dates planifiées dans le passé ne seront pas affectées.')
    await act(async () => change(node.querySelector('input[type=date]'), '2027-01-06'))
    await soumettre()
    expect(client.rpc).toHaveBeenLastCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_enterprise: 'ent', p_employee: 'emp', p_mode: 'personnel', p_attendu: version.id, p_effet: '2027-01-06' }))
    expect(client.from).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce(); expect(enregistre).toHaveBeenCalledOnce()
  })
  it('ne présente pas une semaine vide comme une décision déjà connue', async () => {
    const client = { rpc: vi.fn(async () => rep(null)) }
    await rendre({ client })
    expect(node.textContent).toContain('Aucune semaine versionnée')
    expect(node.querySelector('form')).toBeNull()
    await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent === 'Créer une semaine vide').click())
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
  })
  it('signale un héritage avant de proposer une semaine vide', async () => {
    const client = { rpc: vi.fn(async () => rep({ ...version, mode: 'herite', jours: null })) }
    await rendre({ client })
    expect(node.textContent).toContain('hérite du planning général')
    expect(node.querySelector('form')).toBeNull()
  })
  it('permet de revenir à la semaine générale depuis la même modale', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(version) : { data: '42', error: null }) }
    const close = vi.fn(), enregistre = vi.fn()
    await rendre({ client, onClose: close, onEnregistre: enregistre })
    const general = [...node.querySelectorAll('button')].find(b => b.textContent === 'Utiliser l’horaire général')
    await act(async () => general.click())
    expect(client.rpc).toHaveBeenCalledTimes(1)
    expect(node.querySelector('[role="alert"]').textContent).toContain('date d’effet')
    await act(async () => change(node.querySelector('input[type=date]'), '2027-01-06'))
    await act(async () => general.click())
    expect(client.rpc).toHaveBeenLastCalledWith('encheck_semaine_reprendre_general', {
      p_enterprise: 'ent', p_employee: 'emp', p_effet: '2027-01-06', p_attendu: version.id,
    })
    expect(close).toHaveBeenCalledOnce(); expect(enregistre).toHaveBeenCalledOnce()
  })
  it('reste ouverte si le serveur refuse le retour à l’horaire général', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(version) : { data: null, error: { message: 'absent' } }) }
    const close = vi.fn()
    await rendre({ client, onClose: close })
    await act(async () => change(node.querySelector('input[type=date]'), '2027-01-06'))
    await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent === 'Utiliser l’horaire général').click())
    expect(node.querySelector('[role=alert]').textContent).toContain('n’a pas pu être enregistrée')
    expect(close).not.toHaveBeenCalled()
  })
  it('reste ouverte si le serveur refuse la sauvegarde', async () => {
    const client = { rpc: vi.fn(async nom => nom.endsWith('_editeur') ? rep(version) : { data: null, error: { message: 'refus' } }) }
    const close = vi.fn(); await rendre({ client, onClose: close })
    await act(async () => change(node.querySelector('input[type=date]'), '2027-01-06'))
    await soumettre()
    expect(node.querySelector('[role=alert]').textContent).toContain('n’a pas pu être enregistrée')
    expect(close).not.toHaveBeenCalled()
  })
  it('ne ferme pas la nouvelle fiche si une ancienne sauvegarde termine en retard', async () => {
    let terminer
    const client = { rpc: vi.fn((nom, args) => nom.endsWith('_editeur') ? Promise.resolve(rep(args.p_employee === 'emp' ? version : null)) : new Promise(resolve => { terminer = resolve })) }
    const close = vi.fn()
    await rendre({ client, onClose: close })
    await act(async () => change(node.querySelector('input[type=date]'), '2027-01-06'))
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await rendre({ client, employeeId: 'autre', onClose: close })
    expect(node.textContent).toContain('Aucune semaine versionnée')
    await act(async () => terminer({ data: 1, error: null }))
    expect(close).not.toHaveBeenCalled()
    expect(node.textContent).toContain('Aucune semaine versionnée')
  })
  it('ne réutilise pas le brouillon de la première personne lors d’un changement rapide', async () => {
    let resoudrePremiere
    const client = { rpc: vi.fn((_nom, args) => args.p_employee === 'emp' ? new Promise(resolve => { resoudrePremiere = resolve }) : Promise.resolve(rep(null))) }
    await rendre({ client })
    expect(node.textContent).toContain('Chargement')
    await rendre({ client, employeeId: 'autre' })
    expect(node.textContent).toContain('Aucune semaine versionnée')
    await act(async () => resoudrePremiere(rep(version)))
    expect(node.textContent).toContain('Aucune semaine versionnée')
    expect(node.querySelector('form')).toBeNull()
  })
})
