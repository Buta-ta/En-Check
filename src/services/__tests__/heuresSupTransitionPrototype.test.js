import { describe, it, expect, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import FeatureService from '../featureService'
import { preparerSemaineHeuresSup } from '../../../supabase/preparations/horaires/heuresSupTransition'

const lundi = '2027-01-04'
const d = i => new Date(Date.parse(`${lundi}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10)
const jour = (i, secondes = 9 * 3600) => ({ dateStr: d(i), totalWorkedSeconds: secondes })
const grille = (i, debut = '08:00', fin = '16:00') => ({ start_time: debut, end_time: fin, work_days: [i + 1], has_break: false, break_start: null, break_end: null })
const repos = () => ({ start_time: null, end_time: null, work_days: [], has_break: false, break_start: null, break_end: null })
function donnees() {
  const plansParJour = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [d(i), i < 5 ? grille(i) : repos()]))
  return { contexte: { etat: 'complet', plansParJour }, jours: Array.from({ length: 7 }, (_, i) => jour(i, i < 5 ? 9 * 3600 : 0)), feries: new Set() }
}

describe('préparation des heures supplémentaires hebdomadaires versionnées', () => {
  it('applique le seuil de chaque jour et évite le double comptage hebdomadaire', () => {
    const args = donnees()
    // Mardi exceptionnel de 7 h : 2 h supplémentaires plutôt qu'une.
    args.contexte.plansParJour[d(1)] = grille(1, '08:00', '15:00')
    const r = preparerSemaineHeuresSup(args)
    expect(r).toMatchObject({ etat: 'complet', usage: 'simulation_hors_paie' })
    const total = FeatureService.calculateOvertimeForEmployeeWeek({ jours: r.jours, overtimeSettings: { weekly_threshold: 40, rate_normal: 25, rate_major: 50 } })
    expect(total).toMatchObject({ heuresTravaillees: 45 * 3600, heuresSuppJournalieres: 6 * 3600, heuresSuppHebdo: 0, heuresSuppTotales: 6 * 3600 })
    expect(total.joursDetail[1].heuresSuppJour).toBe(2 * 3600)
  })
  it('met en évidence que le moteur hybride ne remplace pas un décompte purement hebdomadaire', () => {
    const args = donnees()
    // 12 h puis quatre jours de 7 h : 40 h sur la semaine, mais 4 h au-delà
    // de l'horaire de lundi. Le résultat historique est hybride, pas légal universel.
    args.jours.forEach((j, i) => { j.totalWorkedSeconds = (i === 0 ? 12 : i < 5 ? 7 : 0) * 3600 })
    const r = preparerSemaineHeuresSup(args)
    const total = FeatureService.calculateOvertimeForEmployeeWeek({ jours: r.jours, overtimeSettings: { weekly_threshold: 40 } })
    expect(total).toMatchObject({ heuresTravaillees: 40 * 3600, depassementHebdoSecondes: 0, heuresSuppTotales: 4 * 3600 })
    expect(r.usage).toBe('simulation_hors_paie')
  })
  it('conserve le repos et le traitement weekend existant du moteur', () => {
    const args = donnees(); args.jours[5].totalWorkedSeconds = 2 * 3600
    const r = preparerSemaineHeuresSup(args)
    const total = FeatureService.calculateOvertimeForEmployeeWeek({ jours: r.jours, overtimeSettings: { weekly_threshold: 100, include_weekends: true } })
    expect(total.joursDetail[5].heuresSuppJour).toBe(2 * 3600)
  })
  it('refuse un horaire de nuit ou une pause que le moteur historique ne sait pas évaluer', () => {
    const args = donnees(); args.contexte.plansParJour[d(1)] = grille(1, '22:00', '06:00')
    expect(preparerSemaineHeuresSup(args)).toEqual({ etat: 'incompatible', raison: 'duree_planning', jour: d(1) })
    args.contexte.plansParJour[d(1)] = { ...grille(1), has_break: true, break_start: '12:00', break_end: '12:00' }
    expect(() => preparerSemaineHeuresSup(args)).toThrow('Planning indisponible')
  })
  it('refuse un férié plutôt que de perdre sa majoration', () => {
    const args = donnees(); args.feries.add(d(3))
    expect(preparerSemaineHeuresSup(args)).toEqual({ etat: 'incompatible', raison: 'ferie', jour: d(3) })
  })
  it('refuse un jour manquant, une semaine tronquée ou un temps invalide', () => {
    const args = donnees(); delete args.contexte.plansParJour[d(0)]
    expect(() => preparerSemaineHeuresSup(args)).toThrow()
    const autre = donnees(); autre.jours.pop()
    expect(() => preparerSemaineHeuresSup(autre)).toThrow()
    const troisieme = donnees(); troisieme.jours[1].totalWorkedSeconds = -1
    expect(() => preparerSemaineHeuresSup(troisieme)).toThrow()
  })
})
