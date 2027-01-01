// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ pdf: vi.fn() }))
vi.mock('../../lib/pdfAccidentCnss', () => ({ remplirFormulaireAccidentCnss: mocks.pdf }))
import BrouillonAccidentCnss from '../BrouillonAccidentCnss'

const champ = valeur => ({ statut: 'a_confirmer', valeur, source: 'fiche' })
const identites = { employeur: { nom: champ('Société') }, victime: { nom: champ('DOSSOU'), prenoms: champ('Awa') } }
let host, root, clic
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.pdf.mockReset().mockResolvedValue(new Uint8Array([1, 2, 3]))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }))
  vi.stubGlobal('URL', Object.assign(globalThis.URL, { createObjectURL: vi.fn(() => 'blob:demo'), revokeObjectURL: vi.fn() }))
  clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  await act(async () => root.render(<BrouillonAccidentCnss identites={identites} accident={{ survenu_le: '2026-12-28T17:40' }} />))
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); clic.mockRestore(); vi.unstubAllGlobals() })

it('propose des valeurs modifiables et prépare le PDF avec la correction', async () => {
  const employeur = [...host.querySelectorAll('label')].find(l => l.textContent.startsWith('Employeur')).querySelector('input')
  expect(employeur.value).toBe('Société')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(employeur, 'Société corrigée')
    employeur.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const lesion = [...host.querySelectorAll('label')].find(l => l.textContent.includes('Nature des lésions')).querySelector('textarea')
  expect(lesion.placeholder).toContain('Coupure')
  const bouton = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF'))
  await act(async () => bouton.click())
  expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ identites: expect.objectContaining({ employeur: expect.objectContaining({ nom: expect.objectContaining({ valeur: 'Société corrigée' }) }) }) }))
  expect(clic).toHaveBeenCalledOnce()
  expect(identites.employeur.nom.valeur).toBe('Société')
})

it('affiche une erreur sans télécharger si le champ ne tient pas sur le modèle', async () => {
  mocks.pdf.mockRejectedValue(new Error('Champ trop long'))
  const bouton = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF'))
  await act(async () => bouton.click())
  expect(host.querySelector('[role="alert"]').textContent).toContain('Champ trop long')
  expect(clic).not.toHaveBeenCalled()
})

it('garde les faits corrigés dans le PDF sans modifier le registre en entrée', async () => {
  const zone = [...host.querySelectorAll('label')].find(l => l.textContent.startsWith('Circonstances')).querySelector('textarea')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(zone, 'Chute corrigée')
    zone.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF')).click())
  expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ accident: expect.objectContaining({ circonstances: 'Chute corrigée' }) }))
})

it('ne télécharge pas sans nom de victime', async () => {
  const nom = [...host.querySelectorAll('label')].find(l => l.textContent.startsWith('Nom de la victime')).querySelector('input')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(nom, '')
    nom.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF')).click())
  expect(host.querySelector('[role="alert"]').textContent).toContain('Renseignez')
  expect(mocks.pdf).not.toHaveBeenCalled()
})

it('convertit l’instant enregistré en heure locale béninoise sans dépendre du fuseau du navigateur', async () => {
  await act(async () => root.render(<BrouillonAccidentCnss identites={identites} accident={{ survenu_le: '2026-12-28T23:40:00Z' }} />))
  const date = document.getElementById('acc-cnss-date-accident')
  expect(date.value).toBe('2026-12-29T00:40')
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF')).click())
  expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ accident: expect.objectContaining({ survenu_le: '2026-12-29T00:40' }) }))
})

it('synchronise date, circonstances, témoins et début d’arrêt dans les deux sens pendant une nouvelle saisie', async () => {
  function SaisiePartagee() {
    const [accident, setAccident] = React.useState({ survenu_le: '2026-12-28T17:40', circonstances: '', temoins: '', debut_arret: '' })
    return <>
      <div data-registre>{Object.entries(accident).map(([cle, valeur]) => <label key={cle}>{cle}<input value={valeur} onChange={e => setAccident(prev => ({ ...prev, [cle]: e.target.value }))} /></label>)}</div>
      <BrouillonAccidentCnss identites={identites} accident={accident} onModifierFait={(cle, valeur) => setAccident(prev => ({ ...prev, [cle]: valeur }))} />
    </>
  }
  await act(async () => root.render(<SaisiePartagee />))
  const registre = host.querySelector('[data-registre]')
  const cnss = host.querySelector('.acc-cnss-brouillon')
  const champRegistre = cle => [...registre.querySelectorAll('label')].find(l => l.textContent === cle).querySelector('input')
  const champCnss = libelle => [...cnss.querySelectorAll('label')].find(l => l.textContent.startsWith(libelle)).querySelector('input, textarea')
  const changer = async (element, valeur) => act(async () => {
    const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, valeur)
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (const [cle, libelle, valeur1, valeur2] of [
    ['survenu_le', 'Date et heure de l’accident', '2026-12-27T10:30', '2026-12-26T11:45'],
    ['circonstances', 'Circonstances', 'Glissade', 'Chute au travail'],
    ['temoins', 'Témoins', 'Awa, Cotonou', 'Koffi, Cotonou'],
    ['debut_arret', 'Date de l’arrêt', '2026-12-29', '2026-12-30'],
  ]) {
    await changer(champRegistre(cle), valeur1)
    expect(champCnss(libelle).value).toBe(valeur1)
    await changer(champCnss(libelle), valeur2)
    expect(champRegistre(cle).value).toBe(valeur2)
    await changer(champRegistre(cle), valeur1)
    expect(champCnss(libelle).value).toBe(valeur1)
  }
  await act(async () => [...cnss.querySelectorAll('button')].find(b => b.textContent.includes('Télécharger le PDF')).click())
  expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ accident: expect.objectContaining({ circonstances: 'Glissade', temoins: 'Awa, Cotonou', debut_arret: '2026-12-29' }) }))
})
