import { describe, expect, it, vi } from 'vitest'
import {
  chargerPlanningPublieEmploye,
  chargerPublicationsPlanningAdmin,
  creerJourPublicationPlanning,
  normaliserJourPublicationPlanning,
} from '../planningPublicationSemaine'

const travail = {
  start_time: '22:00:00', end_time: '06:00:00', has_break: true,
  break_start: '23:30:00', break_end: '00:30:00', schedule_id: 'modele-secret',
}

describe('publication exacte d’une semaine vers l’espace employé', () => {
  it('copie les heures propres à la date sans enregistrer l’identifiant du modèle', () => {
    expect(creerJourPublicationPlanning(travail, '2026-11-09', 'Équipe de nuit')).toEqual({
      date: '2026-11-09', etat: 'travail', debut: '22:00', fin: '06:00', pause: true,
      pause_debut: '23:30', pause_fin: '00:30', titre: 'Équipe de nuit',
    })
  })

  it('représente repos, congé, absence, férié et case vide sans inventer des heures', () => {
    expect(creerJourPublicationPlanning({ isRest: true, name: 'Repos' }, '2026-11-09'))
      .toMatchObject({ date: '2026-11-09', etat: 'repos', titre: 'Repos' })
    expect(creerJourPublicationPlanning({ isLeave: true, label: 'Congé annuel' }, '2026-11-10'))
      .toMatchObject({ date: '2026-11-10', etat: 'conge', titre: 'Congé annuel' })
    expect(creerJourPublicationPlanning({ isAbsence: true, label: 'Maladie' }, '2026-11-11'))
      .toMatchObject({ date: '2026-11-11', etat: 'absence', titre: 'Maladie' })
    expect(creerJourPublicationPlanning({ isHoliday: true, isHolidayOnly: true, holiday: { name: 'Fête' } }, '2026-11-12'))
      .toMatchObject({ date: '2026-11-12', etat: 'ferie', titre: 'Fête' })
    expect(creerJourPublicationPlanning(null, '2026-11-13'))
      .toEqual({ date: '2026-11-13', etat: 'sans_horaire' })
  })

  it('refuse une case de planning indisponible et les heures ou pauses invalides', () => {
    expect(() => creerJourPublicationPlanning({ isScheduleUnavailable: true }, '2026-11-09'))
      .toThrow('Horaire indisponible')
    expect(() => creerJourPublicationPlanning({ ...travail, start_time: '—' }, '2026-11-09'))
      .toThrow('Heure de début ou de fin invalide')
    expect(() => creerJourPublicationPlanning({ ...travail, break_start: '08:00', break_end: '09:00' }, '2026-11-09'))
      .toThrow('Horaire de pause invalide')
  })

  it('lit uniquement les publications de la semaine demandée et valide les sept jours du snapshot', async () => {
    const dates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date('2026-11-09T00:00:00Z')
      date.setUTCDate(date.getUTCDate() + index)
      return date.toISOString().slice(0, 10)
    })
    const jours = dates.map((date, index) => ({ date, etat: index === 5 || index === 6 ? 'sans_horaire' : 'travail', ...(index < 5 ? { debut: '08:00', fin: '16:00', pause: false } : {}) }))
    const client = { rpc: vi.fn().mockResolvedValue({ data: {
      complet: true, du: dates[0], au: dates[6], publications: [{ enterprise_id: 'ent-1', employee_id: 'emp-1', revision: 3, jours }],
    }, error: null }) }
    await expect(chargerPublicationsPlanningAdmin(client, dates[0], dates[6], [{ enterprise_id: 'ent-1', id: 'emp-1' }]))
      .resolves.toMatchObject({ 'ent-1:emp-1': { revision: 3, jours: expect.any(Array) } })
    expect(client.rpc).toHaveBeenCalledWith('encheck_planning_publications_admin_lire', {
      p_du: dates[0], p_au: dates[6], p_personnes: [{ enterprise_id: 'ent-1', employee_id: 'emp-1' }],
    })
    client.rpc.mockResolvedValue({ data: {
      complet: true, du: dates[0], au: dates[6], publications: [{ enterprise_id: 'ent-1', employee_id: 'emp-1', revision: 3, jours: jours.slice(0, 6) }],
    }, error: null })
    await expect(chargerPublicationsPlanningAdmin(client, dates[0], dates[6], [{ enterprise_id: 'ent-1', id: 'emp-1' }]))
      .rejects.toThrow('Instantané publié invalide')
  })

  it('normalise une lecture employé valide et rejette une réponse partielle ou falsifiée', async () => {
    const jour = normaliserJourPublicationPlanning({
      date: '2026-11-09', etat: 'travail', debut: '08:00:00', fin: '16:00:00', pause: false,
      titre: 'Horaire', revision: 2, publie_le: '2026-11-08T13:00:00Z',
    })
    expect(jour).toMatchObject({ date: '2026-11-09', etat: 'travail', debut: '08:00', fin: '16:00', revision: 2 })
    expect(normaliserJourPublicationPlanning({ date: '2026-11-09', etat: 'travail', debut: '08:00', fin: '16:00' })).toBeNull()

    const client = { rpc: vi.fn().mockResolvedValue({
      data: { complet: true, du: '2026-11-09', au: '2026-11-15', jours: [jour] }, error: null,
    }) }
    await expect(chargerPlanningPublieEmploye(client, '2026-11-09', '2026-11-15'))
      .resolves.toEqual({ '2026-11-09': jour })
    expect(client.rpc).toHaveBeenCalledWith('encheck_employee_planning_publications_lire', {
      p_du: '2026-11-09', p_au: '2026-11-15',
    })
    client.rpc.mockResolvedValue({ data: { complet: false, du: '2026-11-09', au: '2026-11-15', jours: [] }, error: null })
    await expect(chargerPlanningPublieEmploye(client, '2026-11-09', '2026-11-15')).rejects.toThrow('incomplète')
  })
})
