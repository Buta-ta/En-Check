// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it } from 'vitest'
import ConventionComparaisonHypotheses from './ConventionComparaisonHypotheses'
let root, node
beforeEach(async () => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node); await act(async () => root.render(<ConventionComparaisonHypotheses />)) })
afterEach(async () => { await act(async () => root.unmount()); node.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })
async function change(input, value) { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) }) }
it('affiche un écart manuel et efface le résultat dès que la saisie change', async () => {
  const button = node.querySelector('button')
  await act(async () => button.click())
  expect(node.querySelector('[role=alert]')).not.toBeNull()
  const inputs = node.querySelectorAll('input')
  await change(inputs[0], '100'); await change(inputs[1], '110,25')
  await act(async () => button.click())
  expect(node.querySelector('[role=status]').textContent).toContain('+10,25')
  expect(node.querySelector('[role=status]').textContent).toContain('ni un salaire dû')
  await change(inputs[0], '101')
  expect(node.querySelector('[role=status]')).toBeNull()
})
