// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import AbsencesChemise from '../../components/AbsencesChemise'
import AbsencesKpiCards from '../../components/AbsencesKpiCards'
import useAbsencesKpiVisibility from '../../hooks/useAbsencesKpiVisibility'

const CLE = 'encheck.absences.kpi-visible'
function Montage({ exporter = () => {}, declarer = () => {} }) {
  const [visibles, changer] = useAbsencesKpiVisibility()
  return <>
    <AbsencesChemise titre="Absences" kpiVisibles={visibles} surChangerKpiVisibles={changer} surExporter={exporter} surDeclarer={declarer} />
    <AbsencesKpiCards visibles={visibles} />
    <div data-testid="suite">Calendrier</div>
  </>
}
let host
let root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  localStorage.clear()
})
const monter = (props = {}) => act(async () => root.render(<Montage {...props} />))
const toggle = () => host.querySelector('[role="switch"]')
const cartes = () => host.querySelector('#absences-kpis')
const cliquer = (element) => act(async () => element.click())

describe('Absences — toggle de toutes les cartes KPI', () => {
  it('affiche par défaut les sept KPI et place le toggle juste avant Export', async () => {
    await monter()
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    expect(toggle().nextElementSibling.textContent).toBe('Export')
    expect(toggle().getAttribute('aria-controls')).toBe(cartes().id)
    expect(cartes().hidden).toBe(false)
    expect(cartes().querySelectorAll('.abs-planche')).toHaveLength(7)
  })

  it('masque la poutre entière sans supprimer le calendrier puis réaffiche les sept cartes', async () => {
    await monter()
    await cliquer(toggle())
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(toggle().textContent).toContain('KPI masqués')
    expect(cartes().hidden).toBe(true)
    expect(host.querySelector('[data-testid="suite"]').textContent).toBe('Calendrier')
    expect(localStorage.getItem(CLE)).toBe('false')
    await cliquer(toggle())
    expect(cartes().hidden).toBe(false)
    expect(localStorage.getItem(CLE)).toBe('true')
  })

  it.each([false, true])('restaure le dernier choix %s dès le premier rendu après remontage', async (visible) => {
    localStorage.setItem(CLE, String(visible))
    await monter()
    expect(cartes().hidden).toBe(!visible)
    await cliquer(toggle())
    await act(async () => root.unmount())
    root = createRoot(host)
    await monter()
    expect(cartes().hidden).toBe(visible)
    expect(toggle().getAttribute('aria-checked')).toBe(String(!visible))
  })

  it('revient à l’affichage par défaut pour une valeur de stockage inconnue', async () => {
    localStorage.setItem(CLE, 'invalide')
    await monter()
    expect(cartes().hidden).toBe(false)
  })

  it('continue de fonctionner si lecture et écriture du stockage échouent', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqué') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await monter()
    expect(cartes().hidden).toBe(false)
    await cliquer(toggle())
    expect(cartes().hidden).toBe(true)
    await cliquer(toggle())
    expect(cartes().hidden).toBe(false)
  })

  it('ne change pas le comportement des actions Export et Déclarer', async () => {
    const exporter = vi.fn()
    const declarer = vi.fn()
    await monter({ exporter, declarer })
    await cliquer(toggle().nextElementSibling)
    await cliquer(toggle().nextElementSibling.nextElementSibling)
    expect(exporter).toHaveBeenCalledTimes(1)
    expect(declarer).toHaveBeenCalledTimes(1)
    expect(cartes().hidden).toBe(false)
  })

  it('relie la préférence de la page aux cartes et réserve le toggle à l’onglet Absences', () => {
    const page = readFileSync('src/pages/Absences.jsx', 'utf8')
    expect(page).toContain('const [kpiVisibles, setKpiVisibles] = useAbsencesKpiVisibility()')
    expect(page).toContain('kpiVisibles={kpiVisibles}')
    expect(page).toContain('visibles={kpiVisibles}')
    expect(page).toContain("surChangerKpiVisibles={activeTab === 'absences' ? setKpiVisibles : undefined}")
    const css = readFileSync('src/pages/AbsencesAfroTech.css', 'utf8')
    expect(css).toContain('.abs-etagere[hidden] { display: none; }')
  })
})
