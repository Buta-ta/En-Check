// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ charger: vi.fn() }))
vi.mock('../pointagesTransition', () => ({ chargerPausesPointagesTransition: mock.charger }))
import { usePausesPointagesTransition } from '../usePausesPointagesTransition'

const client = {}
const gens = [{}, {}, {}]
const attente = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
function Vue({ id, generation, actif = true }) {
  const lecture = usePausesPointagesTransition({ client, personnes: [{ id, enterprise_id: 'ent' }], debut: '2027-01-05', fin: '2027-01-05', actif, generation })
  return <output>{lecture.etat}:{lecture.pauses?.[id]?.[0] || '-'}</output>
}
let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; mock.charger.mockReset(); node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
it('écarte les réponses périmées et recharge sur changement de génération des badges', async () => {
  const a = attente(), b = attente(), retour = attente(), reprise = attente()
  mock.charger.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(retour.promise).mockReturnValueOnce(reprise.promise)
  await act(async () => root.render(<Vue id="a" generation={gens[0]} />))
  await act(async () => root.render(<Vue id="b" generation={gens[0]} />))
  await act(async () => root.render(<Vue id="a" generation={gens[0]} />))
  expect(node.textContent).toBe('chargement:-')
  await act(async () => a.resolve({ a: ['ancien'] }))
  await act(async () => b.reject(new Error('ancienne erreur')))
  expect(node.textContent).toBe('chargement:-')
  await act(async () => retour.resolve({ a: ['actuel'] }))
  expect(node.textContent).toBe('disponible:actuel')
  await act(async () => root.render(<Vue id="a" generation={gens[1]} />))
  expect(node.textContent).toBe('chargement:-')
  await act(async () => reprise.reject(new Error('lecture impossible')))
  expect(node.textContent).toBe('erreur:-')
})
