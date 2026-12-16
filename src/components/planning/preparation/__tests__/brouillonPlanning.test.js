import { describe, expect, it, vi, beforeEach } from 'vitest'
import { preparerSemaine, semaineVide } from '../semaine'
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../../../lib/supabase', () => ({ supabase: { rpc } }))
import { enregistrerBrouillonPlanning } from '../../choixPlanningFiche'

const jours = preparerSemaine(semaineVide()).jours
const brouillon = { type: 'versionne', enterpriseId: 'ent', effet: '2027-01-06', jours }
beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: 1, error: null }) })
describe('application du brouillon après création de la personne', () => {
  it('enregistre une semaine personnelle via le serveur avec la nouvelle identité', async () => {
    await enregistrerBrouillonPlanning(brouillon, 'ent', 'nouvelle-personne', true)
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_enterprise: 'ent', p_employee: 'nouvelle-personne', p_effet: brouillon.effet, p_portee: 'semaine', p_mode: 'personnel', p_attendu: null, p_jours: jours }))
  })
  it('refuse un autre périmètre, une identité absente et un changement de parcours avant tout appel', async () => {
    await expect(enregistrerBrouillonPlanning(brouillon, 'autre', 'nouvelle-personne', true)).rejects.toThrow()
    await expect(enregistrerBrouillonPlanning(brouillon, 'ent', '', true)).rejects.toThrow()
    await expect(enregistrerBrouillonPlanning(brouillon, 'ent', 'nouvelle-personne', false)).rejects.toThrow()
    await expect(enregistrerBrouillonPlanning({ payload: { p_enterprise: 'ent' } }, 'ent', 'nouvelle-personne', true)).rejects.toThrow()
    expect(rpc).not.toHaveBeenCalled()
  })
  it('remonte un refus serveur sans écrire dans les anciennes tables', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'refus' } })
    await expect(enregistrerBrouillonPlanning(brouillon, 'ent', 'nouvelle-personne', true)).rejects.toThrow('Planning indisponible')
    expect(rpc).toHaveBeenCalledTimes(1)
  })
  it('conserve le parcours historique quand le mode versionné est éteint', async () => {
    await enregistrerBrouillonPlanning({ payload: { p_enterprise: 'ent', p_mode: 'general', p_modele: null, p_details: {} } }, 'ent', 'nouvelle-personne', false)
    expect(rpc).toHaveBeenCalledWith('encheck_fiche_planning_affecter', expect.objectContaining({ p_enterprise: 'ent', p_employee: 'nouvelle-personne', p_mode: 'general' }))
  })
})
