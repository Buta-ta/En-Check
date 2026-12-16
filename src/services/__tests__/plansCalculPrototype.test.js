import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn() }, supabaseEmployee: { from: vi.fn() }, default: { from: vi.fn() } }))
import { __internal } from '../hoursCalculator'
import { chargerSemaineAdmin } from '../../../supabase/preparations/horaires/semainesVersions'
import { preparerPlansCalcul, preparerAttendusTransition } from '../../../supabase/preparations/horaires/plansCalcul'

const debut = '2027-01-04', fin = '2027-01-06'
const actif = (jour, debut, fin, pause = false, pauseDebut = null, pauseFin = null) => ({ jour, actif: true, debut, fin, pause, pauseDebut, pauseFin })
const repos = jour => ({ jour, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null })
const lignes = [
  { jour: debut, horaire: { etat: 'connu', source: 'general', horaire: actif(1, '08:00', '17:00', true, '12:00', '13:00') } },
  { jour: '2027-01-05', horaire: { etat: 'repos', source: 'personnel', horaire: repos(2) } },
  { jour: fin, horaire: { etat: 'connu', source: 'exception', horaire: actif(3, '22:00', '06:00', true, '23:30', '00:30') } },
]
const lire = async (jours = lignes) => chargerSemaineAdmin({ rpc: async () => ({ data: { etat: 'disponible', jours: jours.map(j => ({ ...j, parametres: { etat: 'inconnu' } })) }, error: null }) }, { enterpriseId: 'e', employeeId: 'p', debut, fin })

describe('pont de calcul préparatoire, non raccordé', () => {
  it('transmet des journées différentes, le repos et une pause de nuit au calcul existant', async () => {
    const result = preparerPlansCalcul(await lire(), { debut, fin })
    expect(result.etat).toBe('complet')
    const { plansParJour } = result
    expect(plansParJour['2027-01-05']).toMatchObject({ work_days: [], start_time: null })
    expect(__internal.computeExpectedForDay(debut, plansParJour[debut])).toBe(8 * 3600)
    expect(__internal.computeExpectedForDay('2027-01-05', plansParJour['2027-01-05'])).toBe(0)
    expect(__internal.computeExpectedForDay(fin, plansParJour[fin])).toBe(7 * 3600)
    const attendu = __internal.computeExpectedForRange({ startDate: debut, endDate: fin, plansParJour, holidaysSet: new Set(), absences: [] })
    expect(attendu.expectedSeconds).toBe(15 * 3600)
  })
  it('ne donne pas de plans utilisables lorsque le passé est inconnu', async () => {
    const incomplet = structuredClone(lignes)
    incomplet[0].horaire = { etat: 'inconnu' }
    expect(preparerPlansCalcul(await lire(incomplet), { debut, fin })).toEqual({ etat: 'incomplet', joursInconnus: [debut] })
  })
  it('refuse une période manquante ou une lecture incomplète', async () => {
    const lecture = await lire()
    delete lecture.jours[fin]
    expect(() => preparerPlansCalcul(lecture, { debut, fin })).toThrow('Planning incomplet')
    expect(() => preparerPlansCalcul(lecture, { debut: '2027-02-30', fin })).toThrow('Période indisponible')
    expect(preparerPlansCalcul({ etat: 'desactive' }, { debut, fin })).toEqual({ etat: 'desactive' })
  })
  it('refuse un plan invalide même si un appelant modifie la lecture', async () => {
    const lecture = await lire()
    lecture.jours[debut].plan.break_end = '20:00'
    expect(() => preparerPlansCalcul(lecture, { debut, fin })).toThrow('Planning incomplet')
  })
})

describe('heures attendues autour de la coupure préparatoire', () => {
  it('réunit les jours anciens et versionnés sans changer les heures attendues', async () => {
    const heures = await lire()
    const transition = { etat: 'disponible', jours: {
      [debut]: { systeme: 'ancien' },
      '2027-01-05': { systeme: 'versionne', horaire: heures.jours['2027-01-05'] },
      [fin]: { systeme: 'versionne', horaire: heures.jours[fin] },
    } }
    const ancienne = { etat: 'disponible', jours: { [debut]: heures.jours[debut] } }
    const resultat = preparerAttendusTransition(transition, ancienne, { debut, fin })
    expect(resultat.etat).toBe('complet')
    const attendu = __internal.computeExpectedForRange({ startDate: debut, endDate: fin, plansParJour: resultat.plansParJour, holidaysSet: new Set(), absences: [] })
    expect(attendu.expectedSeconds).toBe(15 * 3600)
  })
  it('ne remplace jamais un jour versionné inconnu par un ancien horaire', async () => {
    const heures = await lire()
    const transition = { etat: 'disponible', jours: {
      [debut]: { systeme: 'ancien' },
      '2027-01-05': { systeme: 'versionne', horaire: heures.jours['2027-01-05'] },
      [fin]: { systeme: 'versionne', horaire: { etat: 'inconnu' } },
    } }
    const ancienne = { etat: 'disponible', jours: heures.jours }
    expect(preparerAttendusTransition(transition, ancienne, { debut, fin })).toEqual({ etat: 'incomplet', joursInconnus: [fin] })
    delete ancienne.jours[debut]
    expect(() => preparerAttendusTransition(transition, ancienne, { debut, fin })).toThrow('Planning historique indisponible')
  })
  it('refuse une source qui revient à l’ancien après une journée versionnée', async () => {
    const heures = await lire()
    const transition = { etat: 'disponible', jours: {
      [debut]: { systeme: 'versionne', horaire: heures.jours[debut] },
      '2027-01-05': { systeme: 'ancien' }, [fin]: { systeme: 'ancien' },
    } }
    expect(() => preparerAttendusTransition(transition, { etat: 'disponible', jours: heures.jours }, { debut, fin })).toThrow('Planning incomplet')
  })
})
