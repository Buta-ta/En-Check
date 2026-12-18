// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import useExceptionsHorairesPlanning from '../useExceptionsHorairesPlanning'

const employe = (id = 'emp-1', enterprise_id = 'ent-1') => ({ id, enterprise_id })
const differee = () => {
  let resolve, reject
  const promise = new Promise((r, j) => { resolve = r; reject = j })
  return { promise, resolve, reject }
}
function reponse({ p_du, p_au }, presents = {}) {
  const jours = []
  for (let d = new Date(`${p_du}T00:00:00Z`); d.toISOString().slice(0, 10) <= p_au; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10)
    jours.push({ date, statut: presents[date] ? 'present' : 'absent', revision: presents[date] ? 1 : 0, exception: presents[date] || null })
  }
  return { data: { complet: true, du: p_du, au: p_au, jours, nombre_exceptions: Object.keys(presents).length }, error: null }
}
let root, node, courant, rendus, client, options
function Probe(props) {
  const lecture = useExceptionsHorairesPlanning(props)
  useLayoutEffect(() => {
    courant = lecture
    rendus.push(lecture)
  })
  return <span>{lecture.statut}</span>
}
async function afficher(changements = {}) {
  options = { ...options, ...changements }
  await act(async () => root.render(<Probe {...options} />))
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  courant = null; rendus = []
  client = { rpc: vi.fn(async (_nom, params) => reponse(params)) }
  options = { client, personnes: [employe()], debut: '2026-10-12', fin: '2026-10-18' }
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  await act(async () => root.unmount())
  node.remove(); vi.restoreAllMocks()
})

it('termine une seule lecture malgré les tableaux et objets recréés, leur ordre et les doublons', async () => {
  await afficher({ personnes: [employe(), employe('emp-2')] })
  expect(courant.statut).toBe('disponible')
  expect(client.rpc).toHaveBeenCalledTimes(2)
  for (let i = 0; i < 5; i++) await afficher({ personnes: [employe('emp-2'), { ...employe(), first_name: 'Nouveau nom' }, employe()] })
  expect(client.rpc).toHaveBeenCalledTimes(2)
  expect(courant.erreurs).toEqual([])
  expect(rendus.length).toBeLessThan(15)
})

it('reste en chargement puis applique une réponse complète sans exception', async () => {
  const lecture = differee()
  client.rpc.mockImplementation(() => lecture.promise)
  await afficher()
  expect(courant.statut).toBe('chargement')
  expect(courant.parEmploye).toEqual({})
  await act(async () => lecture.resolve(reponse({ p_du: options.debut, p_au: options.fin })))
  expect(courant.parEmploye['emp-1'].statut).toBe('disponible')
  expect(courant.parEmploye['emp-1'].jours['2026-10-12'].statut).toBe('absent')
})

it('remonte le refus individuel, ne le transforme pas en absence et préserve les autres salariés', async () => {
  const erreur = { code: '42501', message: 'Accès refusé (fixture)' }
  client.rpc.mockImplementation(async (_nom, params) => params.p_employee === 'emp-1' ? { data: null, error: erreur } : reponse(params))
  await afficher({ personnes: [employe(), employe('emp-2')] })
  expect(courant.parEmploye['emp-1']).toMatchObject({ statut: 'indisponible', jours: {}, erreur })
  expect(courant.parEmploye['emp-2'].statut).toBe('disponible')
  expect(courant.erreurs).toEqual([{ employeeId: 'emp-1', erreur }])
  expect(console.error).toHaveBeenCalledWith('[planning] lecture des exceptions horaires impossible', { employeeId: 'emp-1', erreur })
})

it('signale une réponse incomplète puis permet un réessai réussi', async () => {
  client.rpc.mockResolvedValueOnce({ data: { complet: false }, error: null })
  await afficher()
  expect(courant.parEmploye['emp-1'].statut).toBe('indisponible')
  expect(courant.erreurs).toHaveLength(1)
  await afficher({ revision: 1 })
  expect(client.rpc).toHaveBeenCalledTimes(2)
  expect(courant.parEmploye['emp-1'].statut).toBe('disponible')
  expect(courant.erreurs).toEqual([])
})

it('masque immédiatement le précédent succès pendant un réessai et ne fait aucun repli après son échec', async () => {
  await afficher()
  const lecture = differee()
  client.rpc.mockImplementationOnce(() => lecture.promise)
  rendus = []
  await afficher({ revision: 1 })
  expect(rendus.every(r => r.statut === 'chargement' && !Object.keys(r.parEmploye).length)).toBe(true)
  await act(async () => lecture.reject(new Error('Réseau indisponible')))
  expect(courant.parEmploye['emp-1'].statut).toBe('indisponible')
  expect(courant.parEmploye['emp-1'].jours).toEqual({})
})

it('ignore une ancienne réponse lors du changement de plage', async () => {
  const ancienne = differee()
  client.rpc.mockImplementationOnce(() => ancienne.promise)
  await afficher()
  await afficher({ debut: '2026-10-19', fin: '2026-10-25' })
  expect(courant.parEmploye['emp-1'].jours['2026-10-19'].statut).toBe('absent')
  await act(async () => ancienne.resolve({ data: { complet: false }, error: null }))
  expect(courant.parEmploye['emp-1'].jours['2026-10-19'].statut).toBe('absent')
  expect(courant.erreurs).toEqual([])
  expect(console.error).not.toHaveBeenCalled()
})

it('ne réutilise pas un ancien succès lors du trajet entreprise A → B → A', async () => {
  await afficher()
  const b = differee(), retourA = differee()
  client.rpc.mockImplementationOnce(() => b.promise)
  await afficher({ personnes: [employe('emp-1', 'ent-2')] })
  expect(courant.statut).toBe('chargement')
  client.rpc.mockImplementationOnce(() => retourA.promise)
  rendus = []
  await afficher({ personnes: [employe()] })
  expect(rendus.every(r => r.statut === 'chargement')).toBe(true)
  await act(async () => b.resolve(reponse({ p_du: options.debut, p_au: options.fin })))
  expect(courant.statut).toBe('chargement')
  await act(async () => retourA.resolve(reponse({ p_du: options.debut, p_au: options.fin })))
  expect(courant.statut).toBe('disponible')
})

it('relit la bonne période en semaine, mois puis jour', async () => {
  await afficher()
  await afficher({ debut: '2026-10-01', fin: '2026-10-31' })
  expect(Object.keys(courant.parEmploye['emp-1'].jours)).toHaveLength(31)
  await afficher({ debut: '2026-10-15', fin: '2026-10-15' })
  expect(Object.keys(courant.parEmploye['emp-1'].jours)).toEqual(['2026-10-15'])
  expect(client.rpc.mock.calls.map(([, p]) => [p.p_du, p.p_au])).toEqual([
    ['2026-10-12', '2026-10-18'], ['2026-10-01', '2026-10-31'], ['2026-10-15', '2026-10-15'],
  ])
})

it('préserve une véritable exception datée', async () => {
  client.rpc.mockImplementation(async (_nom, params) => reponse(params, { '2026-10-12': { etat: 'travail', horaire: { debut: '11:00', fin: '17:00', pause: false } } }))
  await afficher()
  expect(courant.parEmploye['emp-1'].jours['2026-10-12']).toMatchObject({ statut: 'present', source: 'exception', debut: '11:00', fin: '17:00' })
})

it('ne charge rien en mode inactif ou sans salariés éligibles', async () => {
  await afficher({ actif: false })
  expect(courant.statut).toBe('inactif')
  await afficher({ actif: true, personnes: [{ ...employe(), enterprises: { module_planning: false } }] })
  expect(courant.statut).toBe('disponible')
  expect(courant.parEmploye).toEqual({})
  expect(client.rpc).not.toHaveBeenCalled()
})

it('signale un salarié sans entreprise au lieu de le considérer vérifié', async () => {
  await afficher({ personnes: [{ id: 'emp-1' }] })
  expect(courant.parEmploye['emp-1'].statut).toBe('indisponible')
  expect(courant.erreurs).toHaveLength(1)
  expect(client.rpc).not.toHaveBeenCalled()
})

it('remonte une plage invalide sans appel serveur', async () => {
  await afficher({ fin: 'date-invalide' })
  expect(courant.statut).toBe('indisponible')
  expect(courant.erreurs).toHaveLength(1)
  expect(client.rpc).not.toHaveBeenCalled()
})

it('ne journalise pas le rejet d’une lecture après démontage', async () => {
  const lecture = differee()
  client.rpc.mockImplementation(() => lecture.promise)
  await afficher()
  await act(async () => root.unmount())
  await act(async () => lecture.reject(new Error('Ancienne requête')))
  expect(console.error).not.toHaveBeenCalled()
  root = createRoot(node)
})

it('change de client sans exposer le succès du client précédent', async () => {
  await afficher()
  const nouvelle = differee()
  const nouveauClient = { rpc: vi.fn(() => nouvelle.promise) }
  rendus = []
  await afficher({ client: nouveauClient })
  expect(rendus.every(r => r.statut === 'chargement')).toBe(true)
  await act(async () => nouvelle.resolve(reponse({ p_du: options.debut, p_au: options.fin })))
  expect(courant.statut).toBe('disponible')
  expect(nouveauClient.rpc).toHaveBeenCalledTimes(1)
})

it('relit après désactivation puis réactivation, sans ressortir un ancien succès', async () => {
  await afficher()
  await afficher({ actif: false })
  expect(courant.statut).toBe('inactif')
  const nouvelle = differee()
  client.rpc.mockImplementationOnce(() => nouvelle.promise)
  rendus = []
  await afficher({ actif: true })
  expect(rendus.every(r => r.statut === 'chargement')).toBe(true)
  await act(async () => nouvelle.resolve(reponse({ p_du: options.debut, p_au: options.fin })))
  expect(courant.statut).toBe('disponible')
  expect(client.rpc).toHaveBeenCalledTimes(2)
})

it('remonte aussi un échec de résolution du marqueur suivre entreprise', async () => {
  const erreur = { code: '42501', message: 'Historique entreprise refusé (fixture)' }
  client.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponse(params, { '2026-10-12': { etat: 'entreprise', horaire: null } })
    : { data: null, error: erreur })
  await afficher()
  expect(courant.parEmploye['emp-1']).toMatchObject({ statut: 'indisponible', jours: {}, erreur })
  expect(courant.erreurs).toEqual([{ employeeId: 'emp-1', erreur }])
})
