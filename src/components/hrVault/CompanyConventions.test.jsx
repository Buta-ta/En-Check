// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ list: vi.fn(), review: vi.fn() }))
vi.mock('../../services/enterpriseConventionDocuments', () => ({ listerConventionsEntreprise: mocks.list, reserverConvention: vi.fn(), reprendreConvention: vi.fn(), definirRevueConvention: mocks.review }))
vi.mock('../StorageDocumentLink', () => ({ default: ({ children }) => <span>{children}</span> }))
import CompanyConventions from './CompanyConventions'
let container, root
const pending = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const row = (title) => ({ id: title, title, document_type: 'convention', file_name: 'x.pdf', uploaded_by: 'a' })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.list.mockReset(); mocks.review.mockReset()
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })
it('ignore une réponse ancienne après une actualisation et masque les données si la lecture échoue', async () => {
  const old = pending(), recent = pending()
  mocks.list.mockReturnValueOnce(old.promise).mockReturnValueOnce(recent.promise).mockRejectedValueOnce(new Error('Accès refusé'))
  await act(async () => root.render(<CompanyConventions enterpriseId="e1" adminId="a" canWrite={false} busy={false} onBusy={() => {}} />))
  await act(async () => container.querySelector('button').click())
  await act(async () => recent.resolve([row('Résultat récent')]))
  await act(async () => old.resolve([row('Résultat périmé')]))
  expect(container.textContent).toContain('Résultat récent')
  expect(container.textContent).not.toContain('Résultat périmé')
  await act(async () => container.querySelector('button').click())
  expect(container.textContent).toContain('Accès refusé')
  expect(container.textContent).not.toContain('Résultat récent')
})

it('signale une revue échue et enregistre la date sans proposer de suppression', async () => {
  mocks.list.mockResolvedValue([{ ...row('Accord'), review_on: '2000-01-01' }])
  mocks.review.mockResolvedValue()
  await act(async () => root.render(<CompanyConventions enterpriseId="e1" adminId="a" canWrite busy={false} onBusy={() => {}} />))
  expect(container.textContent).toContain('À examiner')
  expect(container.textContent).toContain('suppression manuelle sécurisée n’est pas encore disponible')
  const form = [...container.querySelectorAll('form')].find((item) => item.textContent.includes('Enregistrer la revue'))
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.review).toHaveBeenCalledWith('Accord', '2000-01-01')
  expect(container.textContent).toContain('Aucune suppression automatique')
})
