import { describe, it, expect } from 'vitest'
import { tauxHoraireDepuisSalaire, brutEstime, secondesTravaillees, sessionsDuJour, sessionEnDirect } from '../estimationBrut'

const h = (hhmm) => `2026-10-24T${hhmm}:00`

describe('estimationBrut', () => {
  it('taux horaire = salaire ÷ diviseur, défaut 173,33', () => {
    expect(tauxHoraireDepuisSalaire({ salaireBase: 173330, hourlyDivisor: 173.33, devise: 'XOF' })).toBeCloseTo(1000)
    expect(tauxHoraireDepuisSalaire({ salaireBase: 173330, hourlyDivisor: null, devise: 'XOF' })).toBeCloseTo(1000)
  })

  it('aucun taux sans salaire, sans devise ou si la lecture de paie a échoué', () => {
    expect(tauxHoraireDepuisSalaire({ salaireBase: 0, hourlyDivisor: 173, devise: 'XOF' })).toBeNull()
    expect(tauxHoraireDepuisSalaire({ salaireBase: 1000, hourlyDivisor: 173, devise: null })).toBeNull()
    expect(tauxHoraireDepuisSalaire({ salaireBase: 1000, hourlyDivisor: 173, devise: 'XOF', lectureOk: false })).toBeNull()
  })

  it('brut = taux × heures', () => {
    expect(brutEstime(1000, 5400)).toBeCloseTo(1500)
    expect(brutEstime(null, 5400)).toBeNull()
  })

  it('temps en direct : cumul fermé + session ouverte moins pauses', () => {
    const debut = new Date(h('08:00')).getTime()
    const maintenant = debut + 3600 * 1000
    expect(secondesTravaillees({ cumuleSecondes: 1800, debutSessionMs: debut, maintenantMs: maintenant, pauseSecondes: 600 })).toBe(1800 + 3000)
    expect(secondesTravaillees({ cumuleSecondes: 1800, debutSessionMs: null, maintenantMs: maintenant })).toBe(1800)
  })

  it('découpe entrées et sorties, détecte la session ouverte', () => {
    const s = sessionsDuJour([
      { check_type: 'out', check_time: h('12:00') },
      { check_type: 'in', check_time: h('08:00') },
      { check_type: 'in', check_time: h('13:00') },
    ])
    expect(s.cumuleSecondes).toBe(4 * 3600)
    expect(s.debutSessionMs).toBe(new Date(h('13:00')).getTime())
    expect(s.premiereEntreeMs).toBe(new Date(h('08:00')).getTime())
  })

  it('une session ouverte depuis plus de 18 h n’est plus en direct', () => {
    const debut = new Date(h('06:00')).getTime()
    expect(sessionEnDirect(debut, debut + 17 * 3600 * 1000)).toBe(true)
    expect(sessionEnDirect(debut, debut + 19 * 3600 * 1000)).toBe(false)
  })
})
