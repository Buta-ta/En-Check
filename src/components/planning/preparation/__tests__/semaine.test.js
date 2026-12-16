import { describe, it, expect } from 'vitest'
import { semaineVide, semaineDepuisAncien, copierJour, validerSemaine, preparerSemaine } from '../semaine'

describe('semaine personnalisable', () => {
  it('ne fabrique ni jour ni heure lors de la reprise historique', () => {
    expect(semaineDepuisAncien()).toBeNull()
    expect(semaineDepuisAncien({ work_days: [1, 1] })).toBeNull()
    expect(semaineDepuisAncien({ work_days: [] }).every(j => !j.actif)).toBe(true)
    const s = semaineDepuisAncien({ work_days: [1, 3], start_time: '08:00:00', end_time: '17:00:00', has_break: false })
    expect(s.map(j => j.actif)).toEqual([true, false, true, false, false, false, false])
    expect(s[0]).toMatchObject({ debut: '08:00', fin: '17:00', pause: false })
    expect(semaineDepuisAncien({ work_days: [1], start_time: 'malforme' })[0]).toMatchObject({ debut: '', pause: null })
  })
  it('copie seulement vers les jours explicitement sélectionnés, sans mutation', () => {
    const s = semaineDepuisAncien({ work_days: [1], start_time: '08:00', end_time: '17:00' })
    const copie = copierJour(s, 1, [2, 4])
    expect(copie[1]).toMatchObject({ jour: 2, actif: true, debut: '08:00' })
    expect(copie[2].actif).toBe(false)
    expect(s[1].actif).toBe(false)
  })
  it('accepte des horaires distincts et une pause de nuit comprise dans le service', () => {
    const s = semaineVide()
    s[0] = { ...s[0], actif: true, debut: '22:00', fin: '06:00', pause: true, pauseDebut: '01:00', pauseFin: '01:30' }
    s[1] = { ...s[1], actif: true, debut: '09:00', fin: '18:00' }
    expect(validerSemaine(s)).toEqual([])
    expect(preparerSemaine(s).jours[1]).toMatchObject({ jour: 2, debut: '09:00', fin: '18:00' })
    s[0].pauseDebut = '20:00'; s[0].pauseFin = '21:00'
    expect(validerSemaine(s)[0]).toContain('pause doit être comprise')
  })
  it('refuse les valeurs manquantes, les journées répétées et heures égales', () => {
    const s = semaineVide(); s[0].actif = true
    expect(preparerSemaine(s).jours).toBeNull()
    s[0].debut = '08:00'; s[0].fin = '08:00'
    expect(validerSemaine(s)[0]).toContain('différents')
    s[1].jour = 1
    expect(validerSemaine(s)[0]).toContain('sept jours')
  })
  it('retire les horaires mémorisés dans les jours fermés du résultat', () => {
    const s = semaineVide(); s[0].debut = '08:00'; s[0].pause = true
    expect(preparerSemaine(s).jours[0]).toEqual({ jour: 1, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null })
  })
})
