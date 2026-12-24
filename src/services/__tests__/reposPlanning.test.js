import { describe, expect, it } from 'vitest'
import { evaluerReposPlanning } from '../reposPlanning'

const jour = (start, end) => ({ start_time: start, end_time: end })

describe('evaluerReposPlanning', () => {
  it('recommande un repos si le planning répartit du travail chaque jour sans intervalle de 24 h', () => {
    const semaine = Array.from({ length: 7 }, () => jour('08:00', '20:00'))
    expect(evaluerReposPlanning(semaine, 24)).toMatchObject({ etat: 'repos_a_prevoir' })
  })

  it('ne recommande rien si un intervalle libre de 24 h existe sur un autre jour que dimanche', () => {
    const semaine = Array.from({ length: 7 }, () => jour('08:00', '20:00'))
    semaine[2] = { isRest: true }
    expect(evaluerReposPlanning(semaine, 24)).toMatchObject({ etat: 'repos_identifie' })
  })

  it('marque les horaires inconnus comme contrôle incomplet', () => {
    const semaine = Array.from({ length: 7 }, () => jour('08:00', '20:00'))
    semaine[4] = { isScheduleUndefined: true }
    expect(evaluerReposPlanning(semaine, 24)).toEqual({ etat: 'controle_incomplet' })
  })

  it('traite un service de nuit qui traverse minuit comme un seul intervalle prévu', () => {
    const semaine = Array.from({ length: 7 }, () => ({ isRest: true }))
    semaine[0] = jour('20:00', '06:00')
    semaine[1] = jour('20:00', '06:00')
    expect(evaluerReposPlanning(semaine, 24)).toMatchObject({ etat: 'repos_identifie' })
  })
})
