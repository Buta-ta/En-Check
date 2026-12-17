import { describe, expect, it, vi } from 'vitest'
vi.mock('../../../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { horairePointagesTransition } from '../horairePointagesTransition'

const employee = { id: 'p', enterprise_id: 'e' }
const revision = { type: 'semaine', id: '99' }
const lecture = () => ({ systeme: 'versionne', horaire: { etat: 'connu', source: 'general', revision, plan: { start_time: '22:00', end_time: '06:00', work_days: [2], has_break: true, break_start: '23:30', break_end: '00:30' } }, parametres: { etat: 'connu', source: 'general', revision, bascule: '04:00:00', tolerance_minutes: 7 } })
const lire = l => horairePointagesTransition({ employee, date: '2027-01-05', lecture: l })

describe('horaire versionné affiché dans Pointages', () => {
  it('lit le même créneau et la même pause nocturne que Planning', () => {
    expect(lire(lecture())).toMatchObject({ mode: 'enterprise', startTime: '22:00', endTime: '06:00', hasBreak: true, breakStart: '23:30', breakEnd: '00:30', toleranceMinutes: 7 })
  })
  it('distingue un repos connu et utilise la tolérance par défaut uniquement si elle est connue nulle', () => {
    const l = lecture(); l.horaire = { etat: 'repos', source: 'general', revision }; l.parametres.tolerance_minutes = null
    expect(lire(l)).toMatchObject({ mode: 'none', label: 'Repos prévu', startTime: null, hasBreak: false, toleranceMinutes: 15 })
  })
  it('refuse les données et révisions manquantes au lieu de lire l’horaire courant', () => {
    for (const mutation of [
      l => { delete l.horaire.revision },
      l => { delete l.parametres.revision },
      l => { l.parametres.etat = 'inconnu' },
      l => { l.parametres.tolerance_minutes = -1 },
      l => { l.horaire.plan.work_days = [1] },
      l => { l.systeme = 'ancien' },
    ]) {
      const l = lecture(); mutation(l)
      expect(() => lire(l)).toThrow('Horaire versionné indisponible')
    }
  })
})
