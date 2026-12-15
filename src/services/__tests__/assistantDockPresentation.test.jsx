import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync, existsSync } from 'node:fs'
import AssistantDock from '../../components/AssistantDock'
import { readAssistantContext } from '../assistantContext'
import { ASSISTANT_EXAMPLES } from '../../hooks/useAssistantExamples'
import { parseQuery } from '../queryParser'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../holidayService', () => ({ default: {} }))
vi.mock('react-dom', () => ({ createPortal: children => children }))
const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('../spotlightService', () => ({ searchSpotlight: search }))
vi.mock('../../components/SpotlightSearch/SearchResults', () => ({ default: () => null }))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

describe('Barre assistant — interface, sans modèle externe', () => {
  it('ne réserve aucun espace ni barre basse et garde le dialogue fermé sans appel', () => {
    vi.stubGlobal('document', { body: {} })
    const html = renderToStaticMarkup(<MemoryRouter><AssistantDock /></MemoryRouter>)
    expect(html).not.toContain('ec-assistant-dock')
    expect(html).not.toContain('ec-assistant-space')
    expect(html).not.toContain('ec-assistant-weave')
    expect(html).toContain('Retards aujourd&#x27;hui')
    expect(html).not.toContain('Recherche détaillée')
    expect(html).toContain('aria-label="Recherche intelligente En-Check"')
    expect(html).not.toContain('<dialog open')
    expect(html).toContain('Confidentialité')
    expect(html).not.toContain('Mode de l’assistant')
    expect(search).not.toHaveBeenCalled()
  })
  it('ne considère pas un profil absent ou corrompu comme un contexte', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{broken' })
    expect(readAssistantContext()).toBeNull()
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(readAssistantContext()).toBeNull()
  })
  it('monte après la protection admin et redirige les anciens favoris vers le panneau', () => {
    const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8')
    expect(app).toContain('return <AssistantSearchProvider>{children}<AssistantDock /></AssistantSearchProvider>')
    expect(app).toContain('<Route path="/search" element={<Navigate to="/dashboard?assistant=1" replace />} />')
    expect(app).not.toContain("import SpotlightSearch")
    expect(existsSync(new URL('../../pages/SpotlightSearch.jsx', import.meta.url))).toBe(false)
    const dashboard = readFileSync(new URL('../../components/DashboardExperience.jsx', import.meta.url), 'utf8')
    expect(dashboard).not.toContain('SpotlightFAB')
  })
  it('propose des exemples reconnus par le moteur existant', () => {
    expect(ASSISTANT_EXAMPLES.map(example => parseQuery(example).type)).toEqual([
      'COMMAND', 'ATTENDANCE_SEARCH', 'TASK_SEARCH', 'PAYSLIP_SEARCH',
    ])
  })
  it('ignore les réponses périmées et ne contient aucun appel fournisseur', () => {
    const source = readFileSync(new URL('../../components/AssistantDock.jsx', import.meta.url), 'utf8')
    expect(source).toContain('if (id !== requestId.current) return')
    expect(source).toContain('admin.selectedEnterprise?.id || admin.enterprise_id')
    expect(source).not.toMatch(/functions\.invoke|generateContent|GEMINI_API_KEY|saveSearchHistory/)
    expect(source).not.toMatch(/showModal|onCancel=|<dialog/)
    expect(source).toContain('setExpanded(true)')
  })
})

it('n’ajoute pas de second bandeau culturel à la page', () => {
  vi.stubGlobal('document', { body: {} })
  for (const route of ['/planning', '/absences', '/paie', '/pointages', '/employes', '/pauses']) {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={[route]}><AssistantDock /></MemoryRouter>)
    expect(html).not.toContain('data-cultural-motif')
    expect(html).not.toContain('<dialog')
  }
  expect(search).not.toHaveBeenCalled()
})

it('applique la maquette 2 : largeur plafonnée, fond teinté, capsules et conversation bornée dans le flux', () => {
  const css = readFileSync(new URL('../../styles/assistantDock.css', import.meta.url), 'utf8')
  const skin = css.slice(css.indexOf('/* Selected mockup:'))
  expect(skin).toContain('width: min(100%, 500px)')
  expect(skin).toContain('max-width: 500px')
  expect(skin).toContain('max-height: min(260px, 32dvh)')
  expect(skin).toContain('color-mix(in srgb, var(--charte-aplat)')
  expect(skin).toContain('.ec-assistant-suggestions button')
  expect(skin).not.toMatch(/#[\da-f]{3,8}\b|backdrop-filter|position:\s*fixed/i)
  const workspace = readFileSync(new URL('../../components/AssistantWorkspace.css', import.meta.url), 'utf8')
  expect(workspace).not.toContain('grid-template-columns')
  expect(workspace).not.toMatch(/position:\s*sticky/)
})
