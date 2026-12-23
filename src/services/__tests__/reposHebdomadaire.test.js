import { describe, expect, it } from 'vitest'
import { analyserReposHebdomadaire } from '../reposHebdomadaire'

const session = (jour, debut = '08:00', fin = '16:00') => [
  { employee_id: 'e1', check_type: 'in', check_time: `${jour}T${debut}:00Z` },
  { employee_id: 'e1', check_type: 'out', check_time: `${jour}T${fin}:00Z` },
]

describe('analyserReposHebdomadaire', () => {
  it('signale un contrôle incomplet si la période observée ne couvre pas une semaine complète', () => {
    const result = analyserReposHebdomadaire({
      pointages: [...session('2026-06-01'), ...session('2026-06-02'), ...session('2026-06-03')],
      debut: '2026-06-01', fin: '2026-06-03', fuseau: 'UTC',
    })
    expect(result[0]).toMatchObject({ etat: 'controle_incomplet', alerte: true })
  })

  it('ne conclut pas à une absence de repos lorsqu’un jour n’a aucun pointage', () => {
    const pointages = []
    for (let jour = 1; jour <= 6; jour += 1) pointages.push(...session(`2026-06-0${jour}`))
    const [result] = analyserReposHebdomadaire({
      pointages, debut: '2026-06-01', fin: '2026-06-07', fuseau: 'UTC',
    })
    expect(result.etat).toBe('repos_identifie')
    expect(result.alerte).toBe(false)
  })

  it('alerte si les sept jours sont pointés sans intervalle de repos de 24 heures', () => {
    const pointages = []
    for (let jour = 1; jour <= 7; jour += 1) pointages.push(...session(`2026-06-0${jour}`))
    const [result] = analyserReposHebdomadaire({
      pointages, debut: '2026-06-01', fin: '2026-06-07', fuseau: 'UTC',
    })
    expect(result.etat).toBe('aucun_repos_identifie')
    expect(result.alerte).toBe(true)
  })

  it('signale le contrôle incomplet si une session est ouverte', () => {
    const pointages = []
    for (let jour = 1; jour <= 7; jour += 1) pointages.push(...session(`2026-06-0${jour}`))
    pointages.push({ employee_id: 'e1', check_type: 'in', check_time: '2026-06-04T20:00:00Z' })
    const [result] = analyserReposHebdomadaire({
      pointages, debut: '2026-06-01', fin: '2026-06-07', fuseau: 'UTC',
    })
    expect(result.etat).toBe('controle_incomplet')
    expect(result.alerte).toBe(true)
  })
})
