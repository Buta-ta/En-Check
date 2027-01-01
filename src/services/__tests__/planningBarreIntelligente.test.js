import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: { from: () => ({}), channel: () => ({}) } }))

import { detecterTermePlanning, detecterPlanningPersonne } from '../spotlightService'
import { bornesSemaine } from '../planningEmployeSemaine'
import { resoudreCaseEmploye } from '../../components/planning/resolutionCase'

const basePlanning = {
  getHolidayMap: () => new Map(),
  dayOverrides: {},
  employeeSchedules: [],
  exceptionsHoraires: { statut: 'disponible', parEmploye: { e1: { statut: 'disponible', jours: { '2026-10-28': { statut: 'absent', revision: 0 } } } } },
  semaineVersionneeInterne: false,
  lecturesTransition: { etat: 'indisponible' },
  isPlanningModuleEnabled: () => true,
  absences: [],
  motifDe: (a) => ({ emoji: '🏖️', label: a?.reason || 'Congé', color: '#000' }),
  plannings: [],
}

describe('barre intelligente — demande de planning', () => {
  it('reconnaît « planning de Emma » et garde le nom', () => {
    expect(detecterTermePlanning('planning de Emma')).toBe('emma')
    expect(detecterTermePlanning('horaires de Chacha Biyokila')).toBe('chacha biyokila')
  })

  it('ne change rien à une recherche sans demande de planning', () => {
    expect(detecterTermePlanning('Emma BAYLE')).toBeNull()
    expect(detecterTermePlanning('absences de Emma')).toBeNull()
  })

  it('ne lit pas le planning sans nom', () => {
    expect(detecterTermePlanning('planning')).toBeNull()
    expect(detecterTermePlanning('planning de la semaine')).toBeNull()
  })
})

describe('semaine affichée', () => {
  it('va du lundi au dimanche de la semaine de la date donnée', () => {
    const { debut, fin, dates } = bornesSemaine(new Date(2026, 9, 28)) // mercredi 28/10/2026
    expect(debut).toBe('2026-10-26')
    expect(fin).toBe('2026-11-01')
    expect(dates).toHaveLength(7)
  })
})

describe('case résolue comme le calendrier', () => {
  it('une absence couvrant le jour donne la case Congé', () => {
    const emp = { id: 'e1', enterprise_id: 'x', enterprises: { module_planning: true } }
    const shift = resoudreCaseEmploye(emp, { dateStr: '2026-10-28', dayNum: 3 }, {
      ...basePlanning,
      absences: [{ employee_id: 'e1', status: 'approved', start_date: '2026-10-27', end_date: '2026-10-29', reason: 'conge' }],
    })
    expect(shift.isAbsence).toBe(true)
  })

  it('une lecture d’exceptions incomplète n’affiche jamais un horaire', () => {
    const emp = { id: 'e1', enterprise_id: 'x', enterprises: { module_planning: true } }
    const shift = resoudreCaseEmploye(emp, { dateStr: '2026-10-28', dayNum: 3 }, {
      ...basePlanning,
      exceptionsHoraires: { statut: 'indisponible', parEmploye: {} },
    })
    expect(shift.isScheduleUnavailable).toBe(true)
  })
})

describe('planning d’une personne : la recherche passe avant la réponse générique', () => {
  it('reconnaît les trois formes et extrait le nom seul', () => {
    expect(detecterPlanningPersonne('quel est le planning de chacha ?')).toBe('chacha')
    expect(detecterPlanningPersonne('chacha planning')).toBe('chacha')
    expect(detecterPlanningPersonne('planning chacha')).toBe('chacha')
  })

  it('laisse les questions sur les retards, pointages et sorties aux réponses générales', () => {
    expect(detecterPlanningPersonne('planning des retards')).toBeNull()
    expect(detecterPlanningPersonne('planning pointage aujourd’hui')).toBeNull()
    expect(detecterPlanningPersonne('sorties planning')).toBeNull()
  })

  it('ne renvoie rien sans mot de planning', () => {
    expect(detecterPlanningPersonne('chacha')).toBeNull()
  })
})
