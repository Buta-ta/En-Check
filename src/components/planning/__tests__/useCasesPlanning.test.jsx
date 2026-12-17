// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chargerCasesGrille, grouperPersonnesCases, useCasesPlanning } from '../useCasesPlanning'

let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
const attente = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const ligne = (employee_id, debut = '08:00') => ({ employee_id, jour: '2028-02-28', actif: true, debut, fin:'17:00', pause:false, pauseDebut:null, pauseFin:null, repriseGeneral:false, revision:'1' })
const reponse = (enterprise_id, lignes = []) => ({ data: { enterprise_id, date_minimale:'2028-01-01', lignes }, error:null })
const personnes = [{ id:'p1', enterprise_id:'e1' }]
function Vue({ client, personnes: scope = personnes, actif = true }) {
  const r = useCasesPlanning({ client, personnes: scope, debut:'2028-02-28', fin:'2028-03-01', actif })
  return <output>{r.etat}:{r.entreprises?.e1?.personnelles?.p1?.['2028-02-28']?.debut || '-'}</output>
}

describe('raccordement de lecture groupée des cases', () => {
  it('groupe par entreprise, découpe les lots et rejette les doublons', () => {
    const grands = Array.from({ length:501 }, (_, n) => ({ id:`p${n}`, enterprise_id:'e1' }))
    expect(grouperPersonnesCases(grands).map(x => x.employeeIds.length)).toEqual([500,1])
    expect(() => grouperPersonnesCases([personnes[0], personnes[0]])).toThrow(/indisponible/)
    expect(grouperPersonnesCases([{ id:'z',enterprise_id:'e2' },personnes[0]]).map(g => g.enterpriseId)).toEqual(['e1','e2'])
  })
  it('assemble les cases individuelles et générales et refuse deux généraux contradictoires', async () => {
    const groupes = [{ enterpriseId:'e1', employeeIds:['p1'] }, { enterpriseId:'e1', employeeIds:['p2'] }]
    const client = { rpc: vi.fn().mockResolvedValueOnce(reponse('e1',[ligne(null),ligne('p1')])).mockResolvedValueOnce(reponse('e1',[ligne(null),ligne('p2','09:00')])) }
    const resultat = await chargerCasesGrille(client,{ groupes, debut:'2028-02-28',fin:'2028-03-01' })
    expect(resultat.e1.generales['2028-02-28'].debut).toBe('08:00')
    expect(resultat.e1.personnelles.p2['2028-02-28'].debut).toBe('09:00')
    client.rpc.mockResolvedValueOnce(reponse('e1',[ligne(null)])).mockResolvedValueOnce(reponse('e1',[ligne(null,'10:00')]))
    await expect(chargerCasesGrille(client,{ groupes, debut:'2028-02-28',fin:'2028-03-01' })).rejects.toThrow(/indisponible/)
  })
  it('ne lance aucune lecture quand le branchement est désactivé', async () => {
    const client = { rpc:vi.fn() }
    await act(async () => root.render(<Vue client={client} actif={false} />))
    expect(node.textContent).toBe('desactive:-'); expect(client.rpc).not.toHaveBeenCalled()
  })
  it('ignore les réponses périmées après changement puis retour au périmètre initial', async () => {
    const premiere = attente(), deuxieme = attente(), troisieme = attente()
    const client = { rpc:vi.fn().mockReturnValueOnce(premiere.promise).mockReturnValueOnce(deuxieme.promise).mockReturnValueOnce(troisieme.promise) }
    const autre = [{ id:'p2',enterprise_id:'e2' }]
    await act(async () => root.render(<Vue client={client} />))
    await act(async () => premiere.resolve(reponse('e1',[ligne('p1')])))
    expect(node.textContent).toBe('disponible:08:00')
    await act(async () => root.render(<Vue client={client} personnes={autre} />))
    expect(node.textContent).toBe('chargement:-')
    await act(async () => root.render(<Vue client={client} />))
    expect(node.textContent).toBe('chargement:-')
    await act(async () => deuxieme.resolve(reponse('e2',[ligne('p2')])))
    expect(node.textContent).toBe('chargement:-')
    await act(async () => troisieme.resolve(reponse('e1',[ligne('p1','09:00')])))
    expect(node.textContent).toBe('disponible:09:00')
  })
})
