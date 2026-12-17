// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLecturesTransitionPlanning, grouperPersonnesTransition } from '../useLecturesTransitionPlanning'

let node, root
const dates = { debut: '2027-01-04', fin: '2027-01-05' }
const personnes = [{ id: 'personne-a', enterprise_id: 'entreprise-a' }]
function Affichage(props) {
  const lu = useLecturesTransitionPlanning(props)
  return <div data-etat={lu.etat}>{JSON.stringify(lu.personnes)}<button onClick={lu.actualiser}>Actualiser</button></div>
}
const resultat = args => ({ data: { personnes: args.p_employees.map(employee_id => ({ employee_id, lecture: { etat: 'disponible', jours: [
  { jour: args.p_debut, lecture: { systeme: 'ancien' } },
  { jour: args.p_fin, lecture: { systeme: 'ancien' } },
] } })) }, error: null })
const rendre = async props => act(async () => root.render(<Affichage {...dates} personnes={personnes} {...props} />))
const etat = () => node.firstElementChild.getAttribute('data-etat')
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

describe('chargement préparatoire de la grille', () => {
  it('ne contacte pas le serveur lorsque la lecture est désactivée', async () => {
    const client = { rpc: vi.fn() }
    await rendre({ client })
    expect(etat()).toBe('desactive'); expect(client.rpc).not.toHaveBeenCalled()
  })
  it('regroupe par entreprise et borne les lots sans réutiliser une identité', () => {
    const nombreux = Array.from({ length: 101 }, (_, i) => ({ id: `p-${String(i).padStart(3,'0')}`, enterprise_id: 'a' }))
    expect(grouperPersonnesTransition([...nombreux, { id: 'autre', enterprise_id: 'b' }]).map(g => [g.enterpriseId,g.employeeIds.length])).toEqual([['a',100],['a',1],['b',1]])
    expect(() => grouperPersonnesTransition([...personnes, { ...personnes[0], enterprise_id: 'autre' }])).toThrow('Planning indisponible')
  })
  it('charge une grille groupée et transmet le résultat sans repli', async () => {
    const client = { rpc: vi.fn(async (_nom, args) => resultat(args)) }
    await rendre({ client, actif: true })
    expect(etat()).toBe('disponible')
    expect(node.textContent).toContain('personne-a')
    expect(client.rpc).toHaveBeenCalledWith('encheck_semaine_transition_grille_admin', expect.objectContaining({ p_enterprise: 'entreprise-a', p_employees: ['personne-a'] }))
  })
  it('écarte une réponse tardive après changement de personne', async () => {
    let terminer
    const client = { rpc: vi.fn((_nom, args) => args.p_employees[0] === 'personne-a' ? new Promise(resolve => { terminer = () => resolve(resultat(args)) }) : Promise.resolve(resultat(args))) }
    await rendre({ client, actif: true }); expect(etat()).toBe('chargement')
    await rendre({ client, actif: true, personnes: [{ id: 'personne-b', enterprise_id: 'entreprise-b' }] })
    expect(etat()).toBe('disponible'); expect(node.textContent).toContain('personne-b')
    await act(async () => terminer())
    expect(node.textContent).toContain('personne-b'); expect(node.textContent).not.toContain('personne-a')
  })
  it('ne réaffiche pas un ancien résultat après un trajet A vers B puis A', async () => {
    let terminer
    const client = { rpc: vi.fn((_nom, args) => client.rpc.mock.calls.length === 1 ? Promise.resolve(resultat(args)) : new Promise(resolve => { if (args.p_employees[0] === 'personne-a') terminer = () => resolve(resultat(args)) })) }
    await rendre({ client, actif: true }); expect(etat()).toBe('disponible')
    await rendre({ client, actif: true, personnes: [{ id: 'personne-b', enterprise_id: 'entreprise-b' }] }); expect(etat()).toBe('chargement')
    await rendre({ client, actif: true }); expect(etat()).toBe('chargement')
    expect(node.textContent).not.toContain('personne-a')
    await act(async () => terminer()); expect(etat()).toBe('disponible')
  })
  it('oublie les données lors de la désactivation avant de rouvrir le même périmètre', async () => {
    let terminer
    const client = { rpc: vi.fn((_nom, args) => client.rpc.mock.calls.length === 1 ? Promise.resolve(resultat(args)) : new Promise(resolve => { terminer = () => resolve(resultat(args)) })) }
    await rendre({ client, actif: true }); expect(etat()).toBe('disponible')
    await rendre({ client, actif: false }); expect(etat()).toBe('desactive')
    await rendre({ client, actif: true }); expect(etat()).toBe('chargement')
    expect(node.textContent).not.toContain('personne-a')
    await act(async () => terminer()); expect(etat()).toBe('disponible')
  })
  it('ne réutilise pas les données précédentes après un refus serveur', async () => {
    const client = { rpc: vi.fn(async (_nom, args) => args.p_enterprise === 'entreprise-a' ? resultat(args) : { data: null, error: true }) }
    await rendre({ client, actif: true }); expect(etat()).toBe('disponible')
    await rendre({ client, actif: true, personnes: [{ id: 'personne-b', enterprise_id: 'entreprise-b' }] })
    expect(etat()).toBe('erreur'); expect(node.textContent).not.toContain('personne-a')
  })
  it('actualise après sauvegarde sans montrer la lecture précédente en attendant', async () => {
    let terminer
    const client = { rpc: vi.fn((_nom, args) => client.rpc.mock.calls.length === 1 ? Promise.resolve(resultat(args)) : new Promise(resolve => { terminer = () => resolve(resultat(args)) })) }
    await rendre({ client, actif: true }); expect(etat()).toBe('disponible')
    await act(async () => node.querySelector('button').click())
    expect(etat()).toBe('chargement'); expect(node.textContent).not.toContain('personne-a')
    await act(async () => terminer()); expect(etat()).toBe('disponible')
    expect(client.rpc).toHaveBeenCalledTimes(2)
  })
  it('permet de réessayer après une erreur serveur', async () => {
    const client = { rpc: vi.fn(async (_nom, args) => client.rpc.mock.calls.length === 1 ? { data: null, error: true } : resultat(args)) }
    await rendre({ client, actif: true }); expect(etat()).toBe('erreur')
    await act(async () => node.querySelector('button').click())
    expect(etat()).toBe('disponible'); expect(client.rpc).toHaveBeenCalledTimes(2)
  })
  it('refuse les dates invalides même pour une grille vide', async () => {
    const client = { rpc: vi.fn() }
    await rendre({ client, actif: true, personnes: [], debut: '2027-02-30' })
    expect(etat()).toBe('erreur'); expect(client.rpc).not.toHaveBeenCalled()
  })
})
