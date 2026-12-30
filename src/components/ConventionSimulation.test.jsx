// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import ConventionSimulation from './ConventionSimulation'
let root, node
beforeEach(async () => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node); await act(async () => root.render(<ConventionSimulation />)) })
afterEach(async () => { await act(async () => root.unmount()); node.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })
async function change(element, value) { await act(async () => { const proto = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value); element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) }) }
it('refuse une simulation incomplète, puis affiche un résultat fictif sans montant et efface le résultat modifié', async () => {
  const button = node.querySelector('button')
  await act(async () => button.click())
  expect(node.querySelector('[role=alert]').textContent).toContain('scénario')
  const selects = node.querySelectorAll('select'), dates = node.querySelectorAll('input[type=date]')
  await change(selects[0], 'absu_historique'); await change(selects[1], 'primes')
  await change(dates[0], '2015-01-01'); await change(dates[1], '2015-01-31')
  await act(async () => button.click())
  const result = node.querySelector('[role=status]')
  expect(result.textContent).toContain('non attribué à EN NOUS')
  expect(result.textContent).toContain('Fin de validité inconnue')
  expect(result.textContent).toContain('Articles 27–34')
  expect(result.textContent).toContain('ni montant')
  await change(selects[1], 'conges')
  expect(node.querySelector('[role=status]')).toBeNull()
  await act(async () => button.click())
  expect(node.querySelector('[role=status]').textContent).toContain('Cela ne signifie pas')
})
