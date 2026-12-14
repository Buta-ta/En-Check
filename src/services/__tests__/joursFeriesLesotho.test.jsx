// @vitest-environment jsdom
// Maquette 2 remplace les assertions de géométrie CSS de l’ancien registre.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
const { api, reads } = vi.hoisted(() => ({ api: {
  getRegisterForEnterprise: vi.fn(), createHoliday: vi.fn(), updateHoliday: vi.fn(), deleteHoliday: vi.fn(), toggleGlobalHoliday: vi.fn(),
}, reads: { list: [] } }))
vi.mock('../holidayService', () => ({ default: api }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: () => q, order: async () => ({ data: reads.list, error: null }) }; return q
} } }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }) }))
vi.mock('../../components/SidebarUnique', () => ({ default: ({ surEntreprise }) => <nav><button onClick={() => surEntreprise('e1')}>Choix A</button><button onClick={() => surEntreprise('e2')}>Choix B</button></nav> }))
import JoursFeries, { RegistreEntreprise } from '../../pages/JoursFeries'
import { culturalMotifForPath } from '../../components/culturalMotif'
import { chercherFeries, contextePays, dateAnnuelle, lignesRegistre } from '../joursFeriesRegistre'
const YEAR = new Date().getFullYear()
const globalHoliday = (id, name, date, country_code = 'BJ', extra = {}) => ({ id, name, date, enterprise_id: null, country_code, is_recurring: true, is_worked: false, ...extra })
const data = () => ({ enterprise: { id: 'e1', name: 'EN-NOUS', country_code: 'BJ' }, country: 'BJ',
  globals: [globalHoliday('g1', 'Nouvel An', '2000-01-01'), globalHoliday('g2', 'Fête du Travail', '2000-05-01'), globalHoliday('g3', 'Fête nationale', '2000-08-01'), globalHoliday('g4', 'Noël', '2000-12-25')],
  own: [{ id: 'p1', name: 'Journée de l’entreprise', date: `${YEAR}-10-16`, is_recurring: false, is_worked: false, enterprise_id: 'e1', overtime_rate: 0 }], overrides: [] })
let node, root
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
async function render(element) { await act(async () => root.render(element)); await flush() }
async function workspace(register = data(), props = {}) {
  await render(<RegistreEntreprise register={register} loading={false} error="" selection="e1" reload={vi.fn()} isSuperAdmin={false} {...props} />)
}
const buttons = () => [...node.querySelectorAll('button')]
function button(text) { const found = buttons().find(b => b.textContent.trim() === text || b.getAttribute('aria-label') === text); expect(found, text).toBeTruthy(); return found }
async function click(target) { await act(async () => (typeof target === 'string' ? button(target) : target).click()); await flush() }
async function change(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  vi.clearAllMocks(); localStorage.clear(); reads.list = []
  for (const method of ['createHoliday', 'updateHoliday', 'deleteHoliday', 'toggleGlobalHoliday']) api[method].mockResolvedValue({ success: true })
  api.getRegisterForEnterprise.mockResolvedValue(data())
})
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

describe('maquette 2 — structure et données', () => {
  it('conserve les routes culturelles partagées et utilise uniquement les tokens', () => {
    expect(culturalMotifForPath('/jours-feries')).toBe('lesotho')
    expect(culturalMotifForPath('/jours-feries?annee=2026')).toBe('lesotho')
    expect(culturalMotifForPath('/jours-feries/')).toBe('lesotho')
    // Preserve main’s regression check: Pauses now uses the bogolan frame.
    expect(culturalMotifForPath('/pauses')).toBe('bogolan')
    const css = readFileSync('src/pages/JoursFeries.css', 'utf8') + readFileSync('src/components/JoursFeriesInfo.css', 'utf8')
    const tokens = readFileSync('src/styles/tokens.css', 'utf8')
    expect(css).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(/i)
    for (const [, token] of css.matchAll(/var\((--charte-[\w-]+)\)/g)) expect(tokens).toContain(`${token}:`)
  })
  it('reprend la largeur du bloc Heures supplémentaires sans figer la hauteur du contenu', () => {
    const css = readFileSync('src/components/JoursFeriesInfo.css', 'utf8')
    const reference = readFileSync('src/components/EnTeteBento.css', 'utf8')
    for (const rule of ['width: 92.2%', 'max-width: 1400px', 'width: 96%']) {
      expect(css).toContain(rule)
      expect(reference).toContain(rule)
    }
    const frame = css.match(/\.jfr-info \{([^}]+)\}/)[1]
    expect(frame).toContain('min-height: 187px')
    expect(frame).not.toMatch(/(?:^|;)\s*height:/)
    expect(css).not.toContain('overflow: hidden')
  })
  it('présente le registre, la synthèse, le calendrier et le contexte pays', async () => {
    await workspace()
    expect(node.querySelector('h1').textContent).toBe('Jours fériés')
    expect(node.querySelector('.jfr-info-facts').textContent).toContain('EN-NOUS')
    expect(node.querySelector('.jfr-info-facts').textContent).toContain('Bénin')
    expect(node.querySelectorAll('[data-cultural-motif="bogolan"]')).toHaveLength(1)
    expect(node.querySelector('.ec-cultural-band')).toBeNull()
    expect(node.querySelectorAll('h1')).toHaveLength(1)
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    expect(node.querySelectorAll('.jfr-month')).toHaveLength(5)
    expect(node.querySelectorAll('[role="switch"]')).toHaveLength(5)
    expect(node.querySelector('input[type="checkbox"]')).toBeNull()
    expect(node.querySelector('select')).toBeNull()
    expect(node.textContent).toContain('Aperçu')
    expect(node.textContent).toContain('Règles & sources')
  })
  it('le bloc suit l’année affichée et son prochain férié sans données figées', async () => {
    const register = data()
    // Une date récurrente du 31 décembre reste à venir toute l’année courante.
    register.globals = [globalHoliday('g5', 'Dernier jour', '2000-12-31')]
    register.own = []
    await workspace(register)
    expect(node.querySelector('.jfr-info-upcoming time').dateTime).toBe(`${YEAR}-12-31`)
    expect(node.querySelector('.jfr-info-upcoming').textContent).toContain('Dernier jour')
    await click('Année précédente')
    expect(node.querySelector('.jfr-info-facts').textContent).toContain(String(YEAR - 1))
    expect(node.querySelector('.jfr-info-upcoming').textContent).toContain('Aucun à venir')
  })
  it('le bloc ne montre pas les données périmées pendant un chargement ou une erreur', async () => {
    await workspace(data(), { loading: true })
    expect(node.querySelector('.jfr-info').getAttribute('aria-busy')).toBe('true')
    expect(node.querySelector('.jfr-info').textContent).not.toContain('EN-NOUS')
    expect(button('Voir la fiche pays').disabled).toBe(true)
    await workspace(data(), { error: 'Panne', loading: false })
    expect(node.querySelector('.jfr-info').textContent).toContain('Indisponible')
    expect(node.querySelector('.jfr-info').textContent).not.toContain('EN-NOUS')
  })
  it('filtre Pays et Entreprise sans changer de pays', async () => {
    await workspace(); await click('Entreprise')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(1)
    await click('Pays'); expect(node.querySelectorAll('.jfr-row')).toHaveLength(4)
    await click('Tous'); expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
  })
  it('la recherche accepte accents, dates et noms des mois', () => {
    const rows = lignesRegistre(data(), YEAR)
    expect(chercherFeries(rows, 'Tous', 'noel').map(h => h.id)).toEqual(['g4'])
    expect(chercherFeries(rows, 'Tous', 'août').map(h => h.id)).toEqual(['g3'])
    expect(chercherFeries(rows, 'Pays', 'entreprise')).toEqual([])
  })
  it('l’année suivante garde les récurrences, pas les dates ponctuelles', async () => {
    await workspace(); await click('Année suivante')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(4)
    expect(node.textContent).toContain(String(YEAR + 1))
  })
  it('pagine les registres longs par 25 lignes et réinitialise avec le filtre', async () => {
    const register = data()
    register.own = Array.from({ length: 30 }, (_, i) => ({ ...register.own[0], id: `p${i}`, name: `Journée ${i}` }))
    await workspace(register)
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(25)
    await click('Suivant'); expect(node.querySelectorAll('.jfr-row')).toHaveLength(9)
    await click('Pays'); expect(node.querySelectorAll('.jfr-row')).toHaveLength(4)
    expect(node.querySelector('.jfr-pagination')).toBeNull()
  })
  it('un filtre de calendrier est réversible', async () => {
    await workspace()
    const day = node.querySelector('.jfr-days button:not(:disabled)')
    // The current month need not contain an event: move to January.
    if (!day) { for (let i = 0; i < new Date().getUTCMonth(); i++) await click('Mois précédent') }
    const selectable = node.querySelector('.jfr-days button:not(:disabled)')
    expect(selectable).not.toBeNull(); await click(selectable)
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(1)
    await click(buttons().find(b => b.textContent.includes('Retirer le filtre')))
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
  })
  it('les fêtes étrangères restent exclues même dans un registre trop large', async () => {
    const register = data(); register.globals.push(globalHoliday('foreign', 'Fête étrangère', '2000-11-11', 'FR'), globalHoliday('null', 'Sans pays', '2000-02-02', null))
    register.own.push({ ...register.own[0], id: 'other', name: 'Autre entreprise', enterprise_id: 'e2' })
    register.overrides = [{ holiday_id: 'foreign', is_enabled: true }]
    await workspace(register)
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    expect(node.textContent).not.toContain('Fête étrangère')
    expect(node.textContent).not.toContain('Autre entreprise')
  })
  it('un pays absent n’autorise pas tous les pays', async () => {
    const register = data(); register.enterprise.country_code = null
    await workspace(register)
    expect(node.textContent).toContain('Seuls ses jours créés sont affichés')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(1)
  })
  it('le lien ouvre la vraie fiche et dit les limites du calendrier', async () => {
    await workspace(); await click('Voir la fiche pays')
    const dialog = node.querySelector('[role="dialog"]')
    expect(dialog.textContent).toContain('90-019')
    expect(dialog.textContent).toContain('Korité, Tabaski, Maouloud')
    expect(dialog.textContent).toContain('jamais calculées')
    expect(buttons().some(b => b.textContent.includes('Compléter'))).toBe(false)
    await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(node.querySelector('[role="dialog"]')).toBeNull()
  })
  it('une fiche Congo vide ne se transforme pas en calendrier du Bénin', () => {
    const country = contextePays({ country_code: 'COG' })
    expect(country.fiche).toBeTruthy(); expect(country.calendrier).toBeNull()
    expect(contextePays({ country_code: 'FR' }).fiche).toBeNull()
  })
  it('les dates civiles invalides et années hors périmètre ne sont pas projetées', () => {
    expect(dateAnnuelle({ date: '2024-02-29', is_recurring: true }, 2025)).toBeNull()
    expect(dateAnnuelle({ date: '2024-12-25', is_recurring: false }, 2025)).toBeNull()
    expect(dateAnnuelle({ date: 'incorrect' }, 2025)).toBeNull()
  })
})

describe('écritures bornées à l’entreprise', () => {
  it('le toggle Pays utilise l’override existant', async () => {
    await workspace(); await click('Appliquer Nouvel An')
    expect(api.toggleGlobalHoliday).toHaveBeenCalledWith('e1', 'g1', false)
  })
  it('le toggle Entreprise change le travail, jamais sa date récurrente projetée', async () => {
    await workspace(); await click('Jour travaillé : Journée de l’entreprise')
    expect(api.updateHoliday).toHaveBeenCalledWith('p1', 'e1', expect.objectContaining({ is_worked: true, date: `${YEAR}-10-16`, overtime_rate: 0 }))
  })
  it('crée un jour propre, jamais global, même pour un super admin', async () => {
    await workspace(data(), { isSuperAdmin: true }); await click('Ajouter un jour')
    await change(node.querySelector('input[maxlength]'), 'Fête maison')
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await flush()
    expect(api.createHoliday).toHaveBeenCalledWith('e1', expect.objectContaining({ name: 'Fête maison', country_code: 'BJ', is_recurring: false }))
  })
  it('modifie un jour propre en conservant les valeurs dont un taux zéro', async () => {
    await workspace(); await click('Modifier Journée de l’entreprise')
    await change(node.querySelector('input[maxlength]'), 'Nouveau nom')
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await flush()
    expect(api.updateHoliday).toHaveBeenCalledWith('p1', 'e1', expect.objectContaining({ name: 'Nouveau nom', overtime_rate: 0 }))
  })
  it('demande confirmation avant la suppression propre', async () => {
    await workspace(); await click('Modifier Journée de l’entreprise'); await click('Supprimer ce jour')
    expect(api.deleteHoliday).not.toHaveBeenCalled()
    await click('Supprimer')
    expect(api.deleteHoliday).toHaveBeenCalledWith('p1', 'e1')
  })
  it('un échec est signalé et ne ferme pas l’éditeur', async () => {
    api.updateHoliday.mockResolvedValue({ success: false, error: 'Droits insuffisants' })
    await workspace(); await click('Modifier Journée de l’entreprise')
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await flush()
    expect(node.querySelector('[role="dialog"] [role="alert"]').textContent).toBe('Droits insuffisants')
  })
  it('l’import du super admin utilise uniquement le modèle de la fiche sélectionnée', async () => {
    api.getRegisterForEnterprise.mockResolvedValue(data())
    await workspace(data(), { isSuperAdmin: true }); await click('Voir la fiche pays')
    await click(buttons().find(b => b.textContent.includes(`Compléter ${YEAR}`)))
    expect(api.createHoliday).toHaveBeenCalled()
    for (const [tenant, holiday] of api.createHoliday.mock.calls) { expect(tenant).toBeNull(); expect(holiday.country_code).toBe('BJ') }
  })
})

describe('chargement réel de la page et isolation des lectures', () => {
  it('Passer ne termine jamais la lecture : aucun registre périmé ni 100 %', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    let finish
    api.getRegisterForEnterprise.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    expect(node.querySelector('[data-testid="loading-coverage-map"]')).toBeTruthy()
    expect(node.querySelector('[aria-busy="true"]')).toBeTruthy()
    expect(node.textContent).not.toContain('100 %')
    await click('Passer l’animation')
    expect(node.querySelector('.emp-loading-card')).toBeTruthy()
    expect(node.querySelector('.jfr-info').closest('[hidden]')).toBeTruthy()
    await act(async () => finish(data())); await flush()
    expect(node.querySelector('.emp-loading-card')).toBeNull()
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
  })
  it('conserve le pourcentage et ouvre à 2200 ms sans attendre les images', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<MemoryRouter><JoursFeries /></MemoryRouter>))
      expect(node.querySelector('.emp-loading-card')).toBeTruthy()
      expect(node.querySelector('.emp-loading-badge-pct').textContent).toContain('100 %')
      expect(node.querySelector('.pointages-loading-bar-track')).toBeTruthy()
      await act(async () => vi.advanceTimersByTime(2199))
      expect(node.querySelector('.emp-loading-card')).toBeTruthy()
      await act(async () => vi.advanceTimersByTime(1))
      expect(node.querySelector('.emp-loading-card')).toBeNull()
      expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    } finally { vi.useRealTimers() }
  })
  it('après 2200 ms, ouvre dès la fin des données sans rejouer un délai', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    let finish
    api.getRegisterForEnterprise.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<MemoryRouter><JoursFeries /></MemoryRouter>))
      await act(async () => vi.advanceTimersByTime(3000))
      expect(node.querySelector('.emp-loading-card')).toBeTruthy()
      expect(node.textContent).not.toContain('100 %')
      await act(async () => finish(data()))
      expect(node.querySelector('.emp-loading-card')).toBeNull()
      expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    } finally { vi.useRealTimers() }
  })
  it('préférence de mouvement réduit : pas de délai décoratif', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    const previous = window.matchMedia
    window.matchMedia = () => ({ matches: true })
    try {
      await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
      expect(node.querySelector('.emp-loading-card')).toBeNull()
      expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    } finally { window.matchMedia = previous }
  })
  it('un rechargement après écriture garde l’année choisie sans exposer le registre pendant la lecture', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    await click('Passer l’animation')
    await click('Année suivante')
    expect(node.querySelector('.jfr-year strong').textContent).toBe(String(YEAR + 1))
    let finish
    api.getRegisterForEnterprise.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await click(node.querySelector('[role="switch"]'))
    expect(node.querySelector('.emp-loading-card')).toBeTruthy()
    expect(node.querySelector('.jfr-info').closest('[hidden]')).toBeTruthy()
    await act(async () => finish(data())); await flush()
    expect(node.querySelector('.emp-loading-card')).toBeNull()
    expect(node.querySelector('.jfr-year strong').textContent).toBe(String(YEAR + 1))
    expect(api.toggleGlobalHoliday).toHaveBeenCalled()
  })
  it('sans sélection superadmin, ne charge pas le catalogue global', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    expect(node.textContent).toContain('Choisissez une entreprise')
    expect(api.getRegisterForEnterprise).not.toHaveBeenCalled()
  })
  it('reprend le choix mémorisé pour le superadmin', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    localStorage.setItem('last_enterprise_id', 'e1')
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    expect(api.getRegisterForEnterprise).toHaveBeenCalledWith('e1')
    await click('Passer l’animation')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
  })
  it('rechoisir la même entreprise ne bloque pas le chargement', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin', selectedEnterprise: { id: 'e1' } }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    await click('Choix A')
    await click('Passer l’animation')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    expect(api.getRegisterForEnterprise).toHaveBeenCalledTimes(1)
  })
  it('une lecture ancienne ne remplace jamais le pays nouvellement choisi', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    let finishA
    api.getRegisterForEnterprise.mockImplementation(id => id === 'e1' ? new Promise(resolve => { finishA = resolve })
      : Promise.resolve({ enterprise: { id: 'e2', name: 'Entreprise Sénégal', country_code: 'SN' }, globals: [], own: [], overrides: [] }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    await click('Choix A'); await click('Choix B')
    await click('Passer l’animation')
    await act(async () => finishA(data())); await flush()
    expect(node.querySelector('.jfr-info-facts').textContent).toContain('Entreprise Sénégal')
    expect(node.querySelector('.jfr-info-facts').textContent).toContain('Sénégal')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(0)
  })
  it('une panne affiche Réessayer et interdit les écritures', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    api.getRegisterForEnterprise.mockRejectedValue(Error('offline'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>)
    expect(node.querySelector('[role="alert"]').textContent).toContain('Impossible de charger')
    expect(button('Ajouter un jour').disabled).toBe(true)
    api.getRegisterForEnterprise.mockResolvedValue(data()); await click('Réessayer')
    await click('Passer l’animation')
    expect(node.querySelectorAll('.jfr-row')).toHaveLength(5)
    log.mockRestore()
  })
  it('un admin simple ne change pas d’entreprise par le callback du rail', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'e1' }))
    await render(<MemoryRouter><JoursFeries /></MemoryRouter>); await click('Choix B')
    expect(api.getRegisterForEnterprise).toHaveBeenCalledTimes(1)
    expect(api.getRegisterForEnterprise).toHaveBeenCalledWith('e1')
  })
})
