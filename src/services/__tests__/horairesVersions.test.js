import { describe, expect, it, vi } from 'vitest'
import { chargerHorairesVersions, chargerHorairesSession, chargerHorairesBorne } from '../../../supabase/preparations/horaires/horairesVersions'
const params = { enterpriseId: 'e1', employeeId: 'p1', debut: '2027-01-01', fin: '2027-01-02' }
const connu = { etat: 'connu', mode: 'modele', modele_id: 'm1', nom: 'Matin', debut: '09:00:00', fin: '17:00:00', jours: [1,2,3,4,5], pause: false, bascule: '04:00:00', tolerance_minutes: 0 }
const resultat = { etat: 'disponible', jours: [{ jour: '2027-01-01', horaire: { etat: 'inconnu' } }, { jour: '2027-01-02', horaire: connu }] }
function api(data = resultat, error = null) { return { rpc: vi.fn(async () => ({ data, error })) } }
describe('adaptateur des horaires versionnés', () => {
  it('transmet le périmètre et conserve les jours inconnus sans repli', async () => {
    const client = api()
    const lecture = await chargerHorairesVersions(client, params)
    expect(client.rpc).toHaveBeenCalledWith('encheck_horaire_versions_lire_periode', { p_enterprise: 'e1', p_employee: 'p1', p_debut: '2027-01-01', p_fin: '2027-01-02' })
    expect(lecture.jours['2027-01-01']).toEqual({ etat: 'inconnu', mode: null })
    expect(lecture.jours['2027-01-02']).toMatchObject({ etat: 'connu', mode: 'modele', plan: { start_time: '09:00:00', bascule: 240, late_tolerance_minutes: 0, grilleId: 'm1', sourcePlanning: 'affecte' } })
  })
  it('distingue module désactivé et absence explicite', async () => {
    expect(await chargerHorairesVersions(api({ etat: 'desactive' }), params)).toEqual({ etat: 'desactive', jours: {} })
    const data = { ...resultat, jours: [{ jour: '2027-01-01', horaire: { etat: 'aucun', mode: 'general' } }, resultat.jours[1]] }
    expect((await chargerHorairesVersions(api(data), params)).jours['2027-01-01']).toEqual({ etat: 'aucun', mode: 'general' })
  })
  it('rejette une erreur de service et une période ou une identité invalide', async () => {
    await expect(chargerHorairesVersions(api(null, new Error('refus')), params)).rejects.toThrow('refus')
    const client = api()
    for (const p of [{ ...params, employeeId: null }, { ...params, debut: '2027-02-30' }, { ...params, fin: '2028-02-01' }, { ...params, fin: '2026-12-30' }]) {
      await expect(chargerHorairesVersions(client, p)).rejects.toThrow()
    }
    expect(client.rpc).not.toHaveBeenCalled()
  })
  it('refuse une réponse partielle, désordonnée ou un horaire incomplet', async () => {
    const data = [{ ...resultat, jours: resultat.jours.slice(1) }, { ...resultat, jours: [...resultat.jours].reverse() },
      { ...resultat, jours: [resultat.jours[0], { ...resultat.jours[1], horaire: { ...connu, fin: null } }] }]
    for (const val of data) await expect(chargerHorairesVersions(api(val), params)).rejects.toThrow()
  })
})


describe('contrats de lecture pointage versionnée', () => {
  const periode = { debut: params.debut, fin: params.fin }
  it('le salarié ne fournit aucune identité et le passé inconnu reste inconnu', async () => {
    const client = api({ ...resultat, ok: true })
    const lecture = await chargerHorairesSession(client, { ...periode, jeton: 'jeton-test', employeeId: 'ignore' })
    expect(client.rpc).toHaveBeenCalledWith('encheck_horaires_versions_ma_session', { p_jeton:'jeton-test', p_debut: periode.debut, p_fin: periode.fin })
    expect(lecture.jours['2027-01-01'].etat).toBe('inconnu')
  })
  it('la borne transmet le salarié mais ni entreprise arbitraire ni repli', async () => {
    const client = api({ ...resultat, ok: true })
    await chargerHorairesBorne(client, { ...periode, jeton:'borne-test', employeeId:'p1', enterpriseId:'ignore' })
    expect(client.rpc).toHaveBeenCalledWith('encheck_horaires_versions_ma_borne', { p_jeton_borne:'borne-test', p_employee:'p1', p_debut:periode.debut, p_fin:periode.fin })
  })
  it('refuse toute réponse partielle ou jeton invalide sans fuite de jeton dans les erreurs', async () => {
    const client=api(null, new Error('jeton-secret'))
    await expect(chargerHorairesSession(client,{ ...periode, jeton:'jeton-secret' })).rejects.toThrow('Planning indisponible')
    await expect(chargerHorairesBorne(client,{ ...periode, jeton:'jeton-secret', employeeId:'p1' })).rejects.not.toThrow('jeton-secret')
    await expect(chargerHorairesSession(api({ok:false,raison:'jeton_invalide'}),{ ...periode,jeton:'invalide' })).rejects.toThrow('Session indisponible')
    await expect(chargerHorairesSession(api({ ...resultat, ok:true, jours:[] }),{ ...periode,jeton:'x' })).rejects.toThrow('Planning incomplet')
    const erreurTransport = { rpc: vi.fn().mockRejectedValue(new Error('jeton-secret')) }
    await expect(chargerHorairesSession(erreurTransport,{ ...periode,jeton:'jeton-secret' })).rejects.not.toThrow('jeton-secret')
    const vide=api()
    await expect(chargerHorairesSession(vide,{ ...periode,jeton:'' })).rejects.toThrow('Session indisponible')
    expect(vide.rpc).not.toHaveBeenCalled()
  })
  it('distingue un module désactivé d’un horaire absent', async () => {
    expect(await chargerHorairesBorne(api({ ok:true, etat:'desactive' }), { ...periode,jeton:'x',employeeId:'p1' })).toEqual({ etat:'desactive',jours:{} })
  })
})
