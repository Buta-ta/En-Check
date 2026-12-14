// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import AbsencesCalendrier from '../../components/AbsencesCalendrier'

const employes = [
  { id: 'e1', first_name: 'Aïssatou', last_name: 'Diallo', enterprise_id: 'ent1' },
  { id: 'e2', first_name: 'Mamadou', last_name: 'Konaté', enterprise_id: 'ent1' },
]
const absence = {
  id: 'a1', employee_id: 'e1', start_date: '2026-12-07', end_date: '2026-12-08',
  reason: 'conge', status: 'approuve', employees: employes[0],
}
let host
let root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})
const monter = (props = {}) => act(async () => root.render(
  <AbsencesCalendrier annee={2026} mois={11} jourInitial="2026-12-07" mode="semaine"
    employes={employes} absences={[absence]} {...props} />,
))
const cliquer = (element) => act(async () => element.click())

describe('Absences — cases de déclaration et libellés des jours', () => {
  it('envoie le collaborateur et la date affichée, début et fin identiques', async () => {
    const declarer = vi.fn()
    await monter({ onDeclarer: declarer })
    await cliquer(host.querySelector('[data-employe="e1"] .abs-cal-case[data-date="2026-12-10"]'))
    expect(declarer).toHaveBeenCalledExactlyOnceWith({
      employee_id: 'e1', start_date: '2026-12-10', end_date: '2026-12-10',
    })
    expect(host.querySelector('.abs-cal-case').tagName).toBe('BUTTON')
    expect(host.querySelector('.abs-cal-case').type).toBe('button')
    expect(host.querySelector('.abs-cal-case').getAttribute('aria-label')).toContain('Aïssatou Diallo — Lundi 7 déc. 2026')
  })

  it('utilise la bonne ligne après dépliage d’un collaborateur sans absence', async () => {
    const declarer = vi.fn()
    await monter({ onDeclarer: declarer })
    expect(host.querySelector('[data-drop-lane="e2"]')).toBeNull()
    await cliquer(host.querySelector('[data-testid="abs-cal-deplier-tout"]'))
    await cliquer(host.querySelector('[data-drop-lane="e2"] .abs-cal-case[data-date="2026-12-13"]'))
    expect(declarer).toHaveBeenCalledExactlyOnceWith({
      employee_id: 'e2', start_date: '2026-12-13', end_date: '2026-12-13',
    })
  })

  it.each(['jour', 'mois'])('déclare aussi dans le mode %s', async (mode) => {
    const declarer = vi.fn()
    await monter({ mode, onDeclarer: declarer })
    const cases = host.querySelectorAll('[data-drop-lane="e2"] .abs-cal-case')
    expect(cases).toHaveLength(mode === 'jour' ? 1 : 31)
    await cliquer(cases[0])
    expect(declarer).toHaveBeenCalledWith({
      employee_id: 'e2', start_date: mode === 'jour' ? '2026-12-07' : '2026-12-01',
      end_date: mode === 'jour' ? '2026-12-07' : '2026-12-01',
    })
  })

  it('conserve les dates d’une semaine à cheval sur deux années', async () => {
    const declarer = vi.fn()
    await monter({ jourInitial: '2026-12-31', onDeclarer: declarer, absences: [] })
    await cliquer(host.querySelector('[data-testid="abs-cal-deplier-tout"]'))
    await cliquer(host.querySelector('[data-drop-lane="e1"] .abs-cal-case[data-date="2027-01-03"]'))
    expect(declarer).toHaveBeenCalledWith({ employee_id: 'e1', start_date: '2027-01-03', end_date: '2027-01-03' })
  })

  it('le bouton Déclarer ne transmet pas son événement comme préremplissage', async () => {
    const declarer = vi.fn()
    await monter({ onDeclarer: declarer })
    await cliquer(host.querySelector('[data-testid="abs-cal-declarer"]'))
    expect(declarer).toHaveBeenCalledExactlyOnceWith()
  })

  it('une barre garde le tiroir, sans déclencher une nouvelle déclaration', async () => {
    const declarer = vi.fn()
    await monter({ onDeclarer: declarer })
    await cliquer(host.querySelector('[data-testid="abs-cal-barre"]'))
    expect(declarer).not.toHaveBeenCalled()
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('le dépôt de motif continue de préremplir la fiche indépendamment du clic', async () => {
    const deposer = vi.fn()
    const declarer = vi.fn()
    await monter({ onDeclarer: declarer, onDeposerMotif: deposer })
    const lane = host.querySelector('[data-drop-lane="e1"]')
    lane.getBoundingClientRect = () => ({ left: 0, width: 700 })
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperties(event, {
      clientX: { value: 250 },
      dataTransfer: { value: { getData: () => 'formation' } },
    })
    await act(async () => lane.querySelector('.abs-cal-case').dispatchEvent(event))
    expect(deposer).toHaveBeenCalledExactlyOnceWith({ employeeId: 'e1', dateIso: '2026-12-09', motifId: 'formation' })
    expect(declarer).not.toHaveBeenCalled()
  })

  it('n’affiche aucune cible de création sans callback', async () => {
    await monter()
    expect(host.querySelector('.abs-cal-case')).toBeNull()
    expect(host.querySelector('[data-testid="abs-cal-declarer"]')).toBeNull()
    expect(host.querySelector('[data-testid="abs-cal-barre"]')).not.toBeNull()
  })

  it('explique les sept initiales au survol avec le jour complet et la date', async () => {
    await monter()
    const entetes = [...host.querySelectorAll('.abs-cal-jour')]
    expect(entetes.map((e) => e.title)).toEqual([
      'Lundi 7 déc. 2026', 'Mardi 8 déc. 2026', 'Mercredi 9 déc. 2026',
      'Jeudi 10 déc. 2026', 'Vendredi 11 déc. 2026', 'Samedi 12 déc. 2026', 'Dimanche 13 déc. 2026',
    ])
    expect(entetes.map((e) => e.querySelector('.abs-cal-jour-nom').textContent)).toEqual(['L', 'M', 'M', 'J', 'V', 'S', 'D'])
    for (const e of entetes) {
      expect(e.getAttribute('aria-label')).toBe(e.title)
      expect(e.getAttribute('datetime')).toBe(e.dataset.jour)
    }
  })

  it('branche les préremplissages sur le gestionnaire et le formulaire existants de la page', () => {
    const page = readFileSync('src/pages/Absences.jsx', 'utf8')
    expect(page).toContain('onDeclarer={handleAdd}')
    expect(page).toContain('employee_id: prefill?.employee_id ??')
    expect(page).toContain('start_date: prefill?.start_date ??')
    expect(page).toContain('end_date: prefill?.end_date ??')
    expect(page).toContain('setEditingAbsence(null)')
    expect(page).toContain('setShowModal(true)')
    expect(page).toContain('ouvert={showModal}')
    expect(page).toContain('valeurs={formData}')
  })
})
