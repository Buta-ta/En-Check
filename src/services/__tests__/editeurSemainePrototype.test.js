import { describe, expect, it, vi } from 'vitest'
import { chargerEditeurSemaine, enregistrerSemaine, chargerException, enregistrerException, annulerException } from '../../../supabase/preparations/horaires/editeurSemaine'
import { preparerSemaine, semaineVide } from '../../components/planning/preparation/semaine'
const jours = preparerSemaine(semaineVide()).jours
const version = { id: '9007199254740999', effet_le: '2027-01-04', mode: 'personnel', jours, modele_id: null }
const cible = { enterpriseId: 'ent', employeeId: 'emp' }
const client = data => ({ rpc: vi.fn().mockResolvedValue({ data, error: null }) })

describe('contrat préparatoire de l’éditeur de semaine', () => {
  it('charge la dernière version et préserve son identifiant sans arrondi', async () => {
    const c = client({ date_minimale: '2027-01-05', version })
    expect(await chargerEditeurSemaine(c, cible)).toMatchObject({ dateMinimale: '2027-01-05', version: { id: version.id, mode: 'personnel', jours } })
    expect(c.rpc).toHaveBeenCalledWith('encheck_semaine_prototype_editeur', { p_enterprise: 'ent', p_employee: 'emp' })
  })
  it('ne transforme pas une absence de décision ou un héritage en semaine vide', async () => {
    expect((await chargerEditeurSemaine(client({ date_minimale: '2027-01-05', version: null }), cible)).version).toBeNull()
    const herite = { ...version, mode: 'herite', jours: null }
    expect((await chargerEditeurSemaine(client({ date_minimale: '2027-01-05', version: herite }), cible)).version).toMatchObject({ mode: 'herite', jours: null })
  })
  it('enregistre la portée appropriée avec la version lue et les sept jours', async () => {
    const c = client(1)
    await enregistrerSemaine(c, { ...cible, effet: '2027-01-05', jours, version: version.id })
    expect(c.rpc).toHaveBeenCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_employee: 'emp', p_mode: 'personnel', p_attendu: version.id, p_jours: jours }))
    await enregistrerSemaine(c, { enterpriseId: 'ent', effet: '2027-01-05', jours, version: null })
    expect(c.rpc).toHaveBeenLastCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_employee: null, p_mode: 'general', p_attendu: null }))
  })
  it('conserve la version d’une exception annulée et refuse les réponses incohérentes', async () => {
    const params = { ...cible, jour: '2027-01-05' }
    const reponse = { jour: params.jour, date_minimale: '2027-01-05', version: { id: version.id, supprime: true, jours: null } }
    expect(await chargerException(client(reponse), params)).toEqual({ jour: params.jour, dateMinimale: '2027-01-05', version: { id: version.id, supprime: true, jours: null } })
    for (const invalide of [
      { ...reponse, jour: '2027-01-06' },
      { ...reponse, version: { ...reponse.version, jours } },
      { ...reponse, version: { ...reponse.version, id: 1 } },
      { ...reponse, version: { ...reponse.version, supprime: false, jours: null } },
    ]) await expect(chargerException(client(invalide), params)).rejects.toThrow('Planning indisponible')
    const c = client(1)
    await enregistrerException(c, { ...params, jours, version: version.id })
    expect(c.rpc).toHaveBeenLastCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_effet: params.jour, p_portee: 'jour', p_attendu: version.id }))
    await annulerException(c, { ...params, version: version.id })
    expect(c.rpc).toHaveBeenLastCalledWith('encheck_exception_prototype_annuler', expect.objectContaining({ p_jour: params.jour, p_attendu: version.id }))
    await expect(annulerException(c, { ...params, version: null })).rejects.toThrow('Planning indisponible')
  })
  it('refuse les données incomplètes et ne masque pas une écriture refusée par un succès', async () => {
    await expect(chargerEditeurSemaine(client({ date_minimale: '2027-02-30', version: null }), cible)).rejects.toThrow('Planning indisponible')
    await expect(chargerEditeurSemaine(client({ date_minimale: '2027-01-05', version: { ...version, id: Number('9007199254740999') } }), cible)).rejects.toThrow('Planning indisponible')
    const c = { rpc: vi.fn().mockRejectedValue(new Error('détail privé')) }
    await expect(enregistrerSemaine(c, { ...cible, effet: '2027-01-05', jours, version: version.id })).rejects.toThrow(/^Planning indisponible$/)
    await expect(enregistrerSemaine(client(null), { ...cible, effet: '2027-01-05', jours, version: version.id })).rejects.toThrow('Planning indisponible')
  })
})
