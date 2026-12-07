// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ResumeQuotidienEntreprise from '../../components/ResumeQuotidienEntreprise'

const m = vi.hoisted(() => ({ from: vi.fn(), lecture: vi.fn(), modifier: vi.fn(), creer: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: m.from } }))
let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  m.lecture.mockResolvedValue({ data: null, error: null })
  m.modifier.mockResolvedValue({ data: null, error: null })
  m.creer.mockResolvedValue({ data: { resume_quotidien_actif: true }, error: null })
  m.from.mockImplementation(() => ({
    select: () => ({ eq: (_colonne, id) => ({ maybeSingle: () => m.lecture(id) }) }),
    update: (valeur) => { m.modifier(valeur); return { eq: () => ({ select: () => ({ maybeSingle: () => m.modifier() }) }) } },
    insert: (valeur) => { m.creer(valeur); return { select: () => ({ single: () => m.creer() }) } },
  }))
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
const afficher = async () => act(async () => root.render(<ResumeQuotidienEntreprise entrepriseId="entreprise-a" enCours={false} setEnCours={() => {}} />))
const cliquer = async () => act(async () => host.querySelector('button').click())

it('crée une première configuration après une mise à jour sans ligne', async () => {
  await afficher(); await cliquer()
  expect(m.modifier).toHaveBeenCalledWith({ resume_quotidien_actif: true })
  expect(m.creer).toHaveBeenCalledWith({ enterprise_id: 'entreprise-a', resume_quotidien_actif: true })
  expect(host.textContent).toContain('Activé')
})
it('modifie uniquement le réglage lorsque la ligne existe', async () => {
  m.lecture.mockResolvedValue({ data: { resume_quotidien_actif: true }, error: null })
  m.modifier.mockResolvedValue({ data: { resume_quotidien_actif: false }, error: null })
  await afficher(); await cliquer()
  expect(m.modifier).toHaveBeenCalledWith({ resume_quotidien_actif: false })
  expect(m.creer).not.toHaveBeenCalled()
  expect(host.textContent).toContain('Désactivé')
})
it('une erreur de mise à jour ne provoque ni insertion ni succès fictif', async () => {
  m.modifier.mockResolvedValue({ data: null, error: { message: 'refus' } })
  await afficher(); await cliquer()
  expect(m.creer).not.toHaveBeenCalled()
  expect(host.textContent).toContain('Enregistrement non confirmé')
  expect(host.querySelector('button').disabled).toBe(true)
})
it('un conflit à la création reste incertain et ne prétend pas réussir', async () => {
  m.creer.mockResolvedValue({ data: null, error: { code: '23505' } })
  await afficher(); await cliquer()
  expect(host.textContent).toContain('Enregistrement non confirmé')
  expect(host.textContent).not.toContain('Activé')
})

it('ignore la réponse tardive de l’entreprise précédemment sélectionnée', async () => {
  let resoudre
  m.lecture.mockImplementation((id) => id === 'ancienne' ? new Promise((r) => { resoudre = r }) : Promise.resolve({ data: null, error: null }))
  await act(async () => root.render(<ResumeQuotidienEntreprise entrepriseId="ancienne" enCours={false} setEnCours={() => {}} />))
  await act(async () => root.render(<ResumeQuotidienEntreprise entrepriseId="nouvelle" enCours={false} setEnCours={() => {}} />))
  await act(async () => resoudre({ data: { resume_quotidien_actif: true }, error: null }))
  expect(host.textContent).toContain('Désactivé')
  expect(host.textContent).not.toContain('Activé')
})
