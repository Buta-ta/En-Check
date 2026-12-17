import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn() }, supabaseEmployee: { from: vi.fn() }, default: { from: vi.fn() } }))
import { __internal } from '../hoursCalculator'
import { chargerSemaineAdmin } from '../../../supabase/preparations/horaires/semainesVersions'
import { preparerPlansCalcul, preparerAttendusTransition } from '../../../supabase/preparations/horaires/plansCalcul'
import { preparerContexteCalculTransition } from '../../../supabase/preparations/horaires/contexteCalculTransition'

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

describe('pont de calcul daté avec retards, sans activation en production', () => {
  const params = (bascule = '04:00:00', tolerance_minutes = 15) => ({ etat: 'connu', source: 'general', bascule, tolerance_minutes })
  async function contexte() {
    const heures = await lire()
    const transition = { etat: 'disponible', jours: {
      [debut]: { systeme: 'ancien' },
      '2027-01-05': { systeme: 'versionne', horaire: heures.jours['2027-01-05'], parametres: params() },
      [fin]: { systeme: 'versionne', horaire: heures.jours[fin], parametres: params('04:00:00', 10) },
    } }
    const ancienne = { etat: 'disponible', jours: { [debut]: heures.jours[debut] }, parametresParJour: { [debut]: params() } }
    return { transition, ancienne }
  }
  it('donne au moteur les attendus et les retards des bons jours, sans retard au repos', async () => {
    const { transition, ancienne } = await contexte()
    const resultat = preparerContexteCalculTransition(transition, ancienne, { debut, fin })
    expect(resultat.etat).toBe('complet')
    const attendu = __internal.computeExpectedForRange({ startDate: debut, endDate: fin, plansParJour: resultat.plansParJour, holidaysSet: new Set(), absences: [] })
    expect(attendu.expectedSeconds).toBe(15 * 3600)
    const delays = __internal.computeRetardsAlignedRetardsJSX({
      attendances: [
        { check_type: 'in', check_time: `${debut}T08:16:00Z` },
        { check_type: 'in', check_time: '2027-01-05T10:00:00Z' },
        { check_type: 'in', check_time: `${fin}T22:11:00Z` },
      ],
      scheduleResolved: resultat.scheduleResolved, schedulesParJour: resultat.schedulesParJour,
      startDate: debut, endDate: fin, timezone: 'UTC', holidaysSet: new Set(),
    })
    expect(delays).toEqual({ count: 2, total_minutes: 27, ignored_no_schedule: false })
  })
  it('distingue données complètes et révisions simplement présentes, sans prétendre les avoir comparées', async () => {
    const { transition, ancienne } = await contexte()
    const premier = preparerContexteCalculTransition(transition, ancienne, { debut, fin })
    expect(premier.etat).toBe('complet')
    expect(premier.revisions).toBe('non_verifiees')
    expect(premier.joursSansRevisions).toEqual([debut, '2027-01-05', fin])
    const heures = await lire()
    transition.jours[debut] = { systeme: 'versionne', horaire: heures.jours[debut], parametres: params() }
    for (const date of [debut, '2027-01-05', fin]) {
      transition.jours[date].horaire.revision = { type: transition.jours[date].horaire.source === 'exception' ? 'exception' : 'semaine', id: '1' }
      transition.jours[date].parametres.revision = { type: 'semaine', id: '2' }
    }
    const present = preparerContexteCalculTransition(transition, ancienne, { debut, fin })
    expect(present.revisions).toBe('presentes')
    expect(present.joursSansRevisions).toEqual([])
    transition.jours[fin].parametres.revision.id = 2
    expect(preparerContexteCalculTransition(transition, ancienne, { debut, fin })).toMatchObject({ revisions: 'non_verifiees', joursSansRevisions: [fin] })
  })
  it('ne renvoie aucun contexte exploitable pour un jour ou des paramètres inconnus', async () => {
    const { transition, ancienne } = await contexte()
    transition.jours[fin].horaire = { etat: 'inconnu' }
    expect(preparerContexteCalculTransition(transition, ancienne, { debut, fin })).toEqual({ etat: 'incomplet', joursInconnus: [fin] })
    const autre = await contexte()
    autre.transition.jours[fin].parametres = { etat: 'inconnu' }
    expect(preparerContexteCalculTransition(autre.transition, autre.ancienne, { debut, fin })).toEqual({ etat: 'incomplet', joursInconnus: [fin] })
  })
  it('exige les paramètres historiques et refuse un changement de bascule ou une tolérance négative', async () => {
    const { transition, ancienne } = await contexte()
    delete ancienne.parametresParJour[debut]
    expect(() => preparerContexteCalculTransition(transition, ancienne, { debut, fin })).toThrow('Paramètres historiques indisponibles')
    ancienne.parametresParJour[debut] = params('03:00:00')
    expect(preparerContexteCalculTransition(transition, ancienne, { debut, fin })).toEqual({ etat: 'incompatible', raison: 'bascules_differentes' })
    ancienne.parametresParJour[debut] = params('04:00:00', -1)
    expect(preparerContexteCalculTransition(transition, ancienne, { debut, fin })).toEqual({ etat: 'incompatible', raison: 'tolerance_negative', joursIncompatibles: [debut] })
  })
  it('respecte la tolérance zéro et refuse une bascule par jour incompatible', async () => {
    const { transition, ancienne } = await contexte()
    ancienne.parametresParJour[debut].tolerance_minutes = 0
    const resultat = preparerContexteCalculTransition(transition, ancienne, { debut, fin })
    const argumentsRetards = {
      attendances: [{ check_type: 'in', check_time: `${debut}T08:01:00Z` }],
      scheduleResolved: resultat.scheduleResolved, schedulesParJour: resultat.schedulesParJour,
      startDate: debut, endDate: fin, timezone: 'UTC',
    }
    expect(__internal.computeRetardsAlignedRetardsJSX(argumentsRetards)).toMatchObject({ count: 1, total_minutes: 1 })
    resultat.schedulesParJour[debut].bascule = 180
    expect(() => __internal.computeRetardsAlignedRetardsJSX(argumentsRetards)).toThrow('Retards indisponibles')
  })
  it('ne retombe jamais sur une grille globale pour un jour daté manquant', async () => {
    const { transition, ancienne } = await contexte()
    const resultat = preparerContexteCalculTransition(transition, ancienne, { debut, fin })
    delete resultat.schedulesParJour[debut]
    expect(() => __internal.computeRetardsAlignedRetardsJSX({
      attendances: [{ check_type: 'in', check_time: `${debut}T08:16:00Z` }],
      scheduleResolved: { ...resultat.scheduleResolved, heureArrivee: '08:00', workDays: [1] },
      schedulesParJour: resultat.schedulesParJour, startDate: debut, endDate: fin, timezone: 'UTC',
    })).toThrow('Retards indisponibles')
  })
})
