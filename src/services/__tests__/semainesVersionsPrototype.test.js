import { describe, expect, it, vi } from 'vitest'
import { chargerSemaineAdmin, chargerSemaineSalarie, chargerSemaineBorne, chargerTransitionAdmin, chargerTransitionSalarie, chargerTransitionBorne, chargerTransitionsGrille } from '../../../supabase/preparations/horaires/semainesVersions'
const debut = '2027-01-04', fin = '2027-01-06'
const r = { etat: 'disponible', jours: [
  { jour: debut, horaire: { etat: 'connu', source: 'general', horaire: { jour: 1, actif: true, debut: '08:00', fin: '17:00', pause: false, pauseDebut: null, pauseFin: null } }, parametres: { etat: 'connu', source: 'general', bascule: '04:05:30', tolerance_minutes: 15 } },
  { jour: '2027-01-05', horaire: { etat: 'repos', source: 'personnel', horaire: { jour: 2, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null } }, parametres: { etat: 'connu', source: 'personnel', bascule: null, tolerance_minutes: null } },
  { jour: fin, horaire: { etat: 'inconnu' }, parametres: { etat: 'inconnu' } },
] }
const client = data => ({ rpc: vi.fn(async () => ({ data, error: null })) })
describe('adaptateur préparatoire des semaines versionnées', () => {
  it('distingue horaire réel, repos et passé inconnu, sans repli', async () => {
    const c = client(r); const result = await chargerSemaineAdmin(c, { enterpriseId: 'e', employeeId: 'p', debut, fin })
    expect(result.jours[debut]).toMatchObject({ etat: 'connu', plan: { start_time: '08:00', work_days: [1] } })
    expect(result.jours['2027-01-05']).toEqual({ etat: 'repos', source: 'personnel' })
    expect(result.jours[fin]).toEqual({ etat: 'inconnu' })
    expect(result.parametresParJour[debut]).toEqual({ etat: 'connu', source: 'general', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(result.parametresParJour['2027-01-05']).toMatchObject({ etat: 'connu', bascule: null, tolerance_minutes: null })
    expect(result.parametresParJour[fin]).toEqual({ etat: 'inconnu' })
    expect(c.rpc).toHaveBeenCalledWith('encheck_semaine_prototype_periode_admin', expect.objectContaining({ p_employee: 'p', p_enterprise: 'e' }))
  })
  it('refuse les dates manquantes, hors ordre, ou données incohérentes', async () => {
    await expect(chargerSemaineAdmin(client({ ...r, jours: r.jours.slice(0, 2) }), { enterpriseId: 'e', employeeId: 'p', debut, fin })).rejects.toThrow('Planning incomplet')
    const incorrect = structuredClone(r); incorrect.jours[0].horaire.horaire.jour = 2
    await expect(chargerSemaineAdmin(client(incorrect), { enterpriseId: 'e', employeeId: 'p', debut, fin })).rejects.toThrow('Horaire indisponible')
    expect(() => chargerSemaineAdmin(client(r), { enterpriseId: 'e', employeeId: 'p', debut: '2027-02-30', fin })).toThrow()
  })
  it('refuse les paramètres absents ou incohérents au lieu de les inventer', async () => {
    for (const parametres of [undefined, { etat: 'connu', source: 'general', bascule: '99:00:00', tolerance_minutes: 15 }, { etat: 'connu', source: 'general', bascule: null }, { etat: 'connu', source: 'exception', bascule: null, tolerance_minutes: 15 }]) {
      const incorrect = structuredClone(r); incorrect.jours[0].parametres = parametres
      await expect(chargerSemaineAdmin(client(incorrect), { enterpriseId: 'e', employeeId: 'p', debut, fin })).rejects.toThrow('Paramètres indisponibles')
    }
  })
  it('préserve les identifiants de version en texte et refuse les versions mal formées', async () => {
    const avecRevision = structuredClone(r)
    avecRevision.jours[0].horaire.revision = { type: 'semaine', id: '9007199254740993' }
    avecRevision.jours[0].parametres.revision = { type: 'semaine', id: '9007199254740993' }
    const lecture = await chargerSemaineAdmin(client(avecRevision), { enterpriseId: 'e', employeeId: 'p', debut, fin })
    expect(lecture.jours[debut].revision).toEqual({ type: 'semaine', id: '9007199254740993' })
    expect(lecture.parametresParJour[debut].revision).toEqual(lecture.jours[debut].revision)
    for (const revision of [{ type: 'modele', id: '1' }, { type: 'semaine', id: 1 }, { type: 'semaine', id: '0' }, null]) {
      const incorrect = structuredClone(avecRevision); incorrect.jours[0].horaire.revision = revision
      await expect(chargerSemaineAdmin(client(incorrect), { enterpriseId: 'e', employeeId: 'p', debut, fin })).rejects.toThrow('Version indisponible')
    }
  })
  it('ne retourne jamais un jeton présent dans une erreur du fournisseur', async () => {
    const jeton = 'jeton-sensible'; const c = { rpc: vi.fn(async () => { throw new Error(jeton) }) }
    await expect(chargerSemaineSalarie(c, { jeton, debut, fin })).rejects.toThrow(/^Planning indisponible$/)
    await expect(chargerSemaineBorne(c, { jeton, employeeId: 'p', debut, fin })).rejects.toThrow(/^Planning indisponible$/)
  })
  it('exige le résultat de vérification du jeton salarié et borne', async () => {
    await expect(chargerSemaineSalarie(client(r), { jeton: 'test', debut, fin })).rejects.toThrow('Session indisponible')
    const c = client({ ...r, ok: true }); await chargerSemaineBorne(c, { jeton: 'test', employeeId: 'p', debut, fin })
    expect(c.rpc).toHaveBeenCalledWith('encheck_semaine_prototype_periode_borne', expect.objectContaining({ p_employee: 'p' }))
  })
})

describe('lecture préparatoire couvrant la transition', () => {
  const mixte = () => ({ etat: 'disponible', jours: [
    { jour: debut, lecture: { systeme: 'ancien' } },
    { jour: '2027-01-05', lecture: { systeme: 'versionne', horaire: r.jours[1].horaire, parametres: r.jours[1].parametres } },
    { jour: fin, lecture: { systeme: 'versionne', horaire: { etat: 'inconnu' }, parametres: { etat: 'inconnu' } } },
  ] })
  const cible = { enterpriseId: 'e', employeeId: 'p', debut, fin }
  it('préserve la frontière serveur, le repos et l’inconnu sans repli', async () => {
    const c = client(mixte())
    const lu = await chargerTransitionAdmin(c, cible)
    expect(lu.jours[debut]).toEqual({ systeme: 'ancien' })
    expect(lu.jours['2027-01-05']).toMatchObject({ systeme: 'versionne', horaire: { etat: 'repos' }, parametres: { etat: 'connu', bascule: null } })
    expect(lu.jours[fin]).toEqual({ systeme: 'versionne', horaire: { etat: 'inconnu' }, parametres: { etat: 'inconnu' } })
    expect(c.rpc).toHaveBeenCalledWith('encheck_semaine_transition_periode_admin', { p_enterprise: 'e', p_employee: 'p', p_debut: debut, p_fin: fin })
  })
  it('refuse une rupture incohérente, un jour absent et une valeur ancienne déguisée', async () => {
    const retourAncien = mixte(); retourAncien.jours[2].lecture = { systeme: 'ancien' }
    const injection = mixte(); injection.jours[0].lecture.horaire = r.jours[0].horaire
    const absent = mixte(); absent.jours.pop()
    for (const reponse of [retourAncien, injection, absent]) await expect(chargerTransitionAdmin(client(reponse), cible)).rejects.toThrow('Planning incomplet')
  })
  it('valide chaque ligne de la grille et refuse une réponse partielle ou désordonnée', async () => {
    const liste = [{ employee_id: 'p1', lecture: mixte() }, { employee_id: 'p2', lecture: mixte() }]
    const params = { enterpriseId: 'e', employeeIds: ['p1','p2'], debut, fin }
    const lu = await chargerTransitionsGrille(client({ personnes: liste }), params)
    expect(Object.keys(lu)).toEqual(['p1','p2'])
    for (const personnes of [liste.slice(0,1), [...liste].reverse(), [{ ...liste[0], lecture: { etat: 'disponible', jours: [] } }, liste[1]]]) {
      await expect(chargerTransitionsGrille(client({ personnes }), params)).rejects.toThrow()
    }
    await expect(chargerTransitionsGrille(client({ personnes: liste }), { ...params, employeeIds: ['p1','p1'] })).rejects.toThrow('Planning indisponible')
  })
  it('ne laisse pas passer une session salarié ou borne rejetée', async () => {
    const sansJeton = client({ ...mixte(), ok: false })
    await expect(chargerTransitionSalarie(sansJeton, { jeton: 'invalide', debut, fin })).rejects.toThrow('Session indisponible')
    await expect(chargerTransitionBorne(sansJeton, { jeton: 'invalide', employeeId: 'p', debut, fin })).rejects.toThrow('Session indisponible')
    const ok = client({ ...mixte(), ok: true })
    expect((await chargerTransitionSalarie(ok, { jeton: 'test', debut, fin })).jours[debut]).toEqual({ systeme: 'ancien' })
    expect((await chargerTransitionBorne(ok, { jeton: 'test', employeeId: 'p', debut, fin })).jours[fin].systeme).toBe('versionne')
  })
})
