// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ResumeQuotidienEntreprise from '../../components/ResumeQuotidienEntreprise'

const mocks = vi.hoisted(() => ({ lire: vi.fn(), ecrire: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => ({
  select: () => ({ eq: (_col, id) => ({ maybeSingle: () => mocks.lire(id) }) }),
  upsert: (payload) => ({ select: () => ({ single: () => mocks.ecrire(payload) }) }),
}) } }))
let div, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.lire.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.ecrire.mockReset().mockResolvedValue({ data: { resume_quotidien_actif: true }, error: null })
  div = document.createElement('div'); document.body.append(div); root = createRoot(div)
})
afterEach(async () => { await act(async () => root.unmount()); div.remove() })
const render = async (id = 'ent-a') => act(async () => root.render(<ResumeQuotidienEntreprise entrepriseId={id} enCours={false} setEnCours={() => {}} />))
const click = async () => act(async () => div.querySelector('button').click())
it('état absent désactivé puis activation confirmée sur la bonne entreprise', async () => {
  await render(); expect(div.textContent).toContain('Désactivé')
  await click(); expect(mocks.ecrire).toHaveBeenCalledWith({ enterprise_id: 'ent-a', resume_quotidien_actif: true })
  expect(div.textContent).toContain('Activé')
})
it('échec sans affichage de succès et nouvelle action bloquée', async () => {
  mocks.ecrire.mockResolvedValue({ error: new Error('refus') })
  await render(); await click(); expect(div.textContent).toContain('Enregistrement non confirmé')
  expect(div.querySelector('button').disabled).toBe(true)
})
it('la réponse tardive de l’ancienne entreprise est ignorée', async () => {
  let resoudre
  mocks.lire.mockImplementation((id) => id === 'ent-a' ? new Promise((r) => { resoudre = r }) : Promise.resolve({ data: null, error: null }))
  await render('ent-a'); await render('ent-b')
  await act(async () => resoudre({ data: { resume_quotidien_actif: true }, error: null }))
  expect(div.textContent).toContain('Désactivé'); expect(div.textContent).not.toContain('Activé')
})
