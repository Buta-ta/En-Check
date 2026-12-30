// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ list: vi.fn(), review: vi.fn(), decision: vi.fn() }))
vi.mock('../../services/enterpriseConventionDocuments', () => ({ listerConventionsEntreprise: mocks.list, reserverConvention: vi.fn(), reprendreConvention: vi.fn(), definirRevueConvention: mocks.review, deciderRevueConvention: mocks.decision }))
vi.mock('../StorageDocumentLink', () => ({ default: ({ children }) => <span>{children}</span> }))
import CompanyConventions from './CompanyConventions'
let container, root
const pending = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const row = (title) => ({ id: title, title, document_type: 'convention', file_name: 'x.pdf', uploaded_by: 'a' })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.list.mockReset(); mocks.review.mockReset(); mocks.decision.mockReset()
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

it('enregistre une décision sans supprimer le document', async () => {
  mocks.list.mockResolvedValue([{ ...row('Accord'), completed_at: '2026-01-01' }])
  mocks.decision.mockResolvedValue()
  await act(async () => root.render(<CompanyConventions enterpriseId="e1" adminId="a" canWrite busy={false} onBusy={() => {}} />))
  const select = [...container.querySelectorAll('select')].find((item) => item.textContent.includes('Envisager une suppression'))
  await act(async () => { select.value = 'envisager_suppression'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  const form = select.closest('form')
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.decision).not.toHaveBeenCalled()
  await act(async () => form.querySelector('input[type="checkbox"]').click())
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.decision).toHaveBeenCalledWith('Accord', 'envisager_suppression')
  expect(container.textContent).toContain('Aucune pièce n’a été supprimée')
})

it('isole les dépôts non confirmés et distingue leur reprise selon le déposant', async () => {
  mocks.list.mockResolvedValue([
    { ...row('Déposé'), completed_at: '2026-01-01' },
    { ...row('À reprendre'), review_on: '2000-01-01' },
    { ...row('Autre déposant'), uploaded_by: 'b' },
  ])
  await act(async () => root.render(<CompanyConventions enterpriseId="e1" adminId="a" canWrite busy={false} onBusy={() => {}} />))
  const select = [...container.querySelectorAll('select')].find((item) => item.textContent.includes('Dépôts à terminer'))
  expect(select.textContent).toContain('Dépôts à terminer (2)')
  await act(async () => { select.value = 'incompletes'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(container.textContent).not.toContain('Déposé')
  expect(container.textContent).toContain('À reprendre')
  expect(container.textContent).toContain('ne confirme ni sa présence ni son absence')
  expect(container.textContent).toContain('ne prouvent pas que son contenu est identique')
  expect(container.textContent).toContain('Seul le déposant autorisé peut reprendre')
  expect(container.querySelectorAll('.cc-resume')).toHaveLength(1)
})

it('propose des repères documentaires sans qualifier ni modifier une pièce', async () => {
  mocks.list.mockResolvedValue([{ ...row('Complète'), completed_at: '2026-01-01' }, row('Incomplète')])
  await act(async () => root.render(<CompanyConventions enterpriseId="e1" adminId="a" canWrite={false} busy={false} onBusy={() => {}} />))
  const items = [...container.querySelectorAll('.cc-document')]
  expect(items[0].textContent).toContain('Préparer l’examen documentaire')
  expect(items[0].textContent).toContain('signataires et ses annexes')
  expect(items[0].textContent).toContain('versions ultérieures')
  expect(items[0].textContent).toContain('ne permettent pas de conclure')
  expect(items[1].textContent).not.toContain('Préparer l’examen documentaire')
  expect(mocks.review).not.toHaveBeenCalled()
  expect(mocks.decision).not.toHaveBeenCalled()
})
