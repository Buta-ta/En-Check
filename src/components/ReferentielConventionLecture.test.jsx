// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => ({ lister: vi.fn(), lire: vi.fn() }))
vi.mock('../services/referentielConventions', () => ({ listerVersionsConventionPersistantes: api.lister, lireReperesConventionPersistants: api.lire }))
import ReferentielConventionLecture from './ReferentielConventionLecture'
let root, container
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; api.lister.mockReset(); api.lire.mockReset(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container) })
afterEach(async () => { await act(async () => root.unmount()); container.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })
it('affiche les absences sans déduire l’absence de textes', async () => {
  api.lister.mockResolvedValue([])
  await act(async () => root.render(<ReferentielConventionLecture />))
  await act(async () => container.querySelector('button').click())
  expect(container.textContent).toContain('Aucune version visible')
  expect(container.textContent).toContain('ne démontre pas')
})
it('affiche un refus sans présenter de résultat fictif', async () => {
  api.lister.mockRejectedValue(new Error('Accès refusé'))
  await act(async () => root.render(<ReferentielConventionLecture />))
  await act(async () => container.querySelector('button').click())
  expect(container.querySelector('[role=alert]').textContent).toContain('Accès refusé')
  expect(container.querySelector('form')).toBeNull()
})
