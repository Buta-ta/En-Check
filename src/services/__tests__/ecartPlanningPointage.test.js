import { describe, expect, it } from 'vitest'
import { analyserEcartPlanningPointage } from '../ecartPlanningPointage'

const base = {
  date: '2026-11-09', // lundi
  fuseau: 'UTC',
  horaire: { mode: 'enterprise', startTime: '08:00', endTime: '17:00', toleranceMinutes: 0 },
  joursPlanifies: [1, 2, 3, 4, 5],
}
const entree = (heure, jour = base.date) => ({ check_time: `${jour}T${heure}:00Z` })
const sortie = (heure, jour = base.date, auto = false) => ({ check_time: `${jour}T${heure}:00Z`, is_auto_closed: auto })

describe('analyserEcartPlanningPointage', () => {
  it('calcule séparément une arrivée tardive et un départ anticipé', () => {
    expect(analyserEcartPlanningPointage({
      ...base, entree: entree('08:24'), sortie: sortie('16:30'),
    })).toEqual({ statut: 'ecart_a_verifier', ecartArriveeMinutes: 24, ecartDepartMinutes: 30 })
  })

  it('ne signale pas un retard inférieur ou égal à la tolérance par la couche UI', () => {
    const resultat = analyserEcartPlanningPointage({ ...base, entree: entree('08:10') })
    expect(resultat.ecartArriveeMinutes).toBe(10)
    expect(resultat.statut).toBe('ecart_a_verifier')
  })

  it('ne traite pas une journée explicitement non planifiée comme un écart', () => {
    expect(analyserEcartPlanningPointage({ ...base, date: '2026-11-08', entree: entree('08:24', '2026-11-08') }))
      .toMatchObject({ statut: 'jour_non_planifie', ecartArriveeMinutes: null, ecartDepartMinutes: null })
  })

  it('retourne un contexte inconnu si le planning ou le badge d’entrée manque', () => {
    expect(analyserEcartPlanningPointage({ ...base, entree: entree('08:24'), horaire: null }).statut).toBe('contexte_inconnu')
    expect(analyserEcartPlanningPointage({ ...base, entree: null }).statut).toBe('contexte_inconnu')
  })

  it('ne prend pas une sortie auto-clôturée pour un départ réel', () => {
    expect(analyserEcartPlanningPointage({ ...base, entree: entree('08:00'), sortie: sortie('16:00', base.date, true) }))
      .toMatchObject({ statut: 'ecart_a_verifier', ecartArriveeMinutes: 0, ecartDepartMinutes: null })
  })

  it('compare correctement un poste de nuit traversant minuit', () => {
    const resultat = analyserEcartPlanningPointage({
      ...base,
      date: '2026-11-09',
      horaire: { mode: 'enterprise', startTime: '22:00', endTime: '06:00' },
      entree: entree('22:10'),
      sortie: sortie('05:30', '2026-11-10'),
    })
    expect(resultat).toMatchObject({ ecartArriveeMinutes: 10, ecartDepartMinutes: 30 })
  })

  it('n’invente pas une comparaison si les jours planifiés sont inconnus', () => {
    expect(analyserEcartPlanningPointage({ ...base, joursPlanifies: null, entree: entree('08:00') }).statut)
      .toBe('ecart_a_verifier')
  })
})
