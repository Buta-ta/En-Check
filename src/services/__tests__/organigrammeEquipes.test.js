import { describe, expect, it } from 'vitest'
import { construireArbreEquipes } from '../../lib/organigrammeEquipes'

const equipe = (id, name, leaderId, managerId = null) => ({
  id,
  name,
  leader_employee_id: leaderId,
  leader: leaderId ? { id: leaderId, first_name: name, manager_employee_id: managerId } : null,
})

const trouver = (noeuds, id) => noeuds.find((noeud) => noeud.id === id)

describe('hiérarchie des équipes dérivée des responsables existants', () => {
  it('relie une équipe uniquement au groupe dirigé par le responsable direct de son chef', () => {
    const arbre = construireArbreEquipes([
      equipe('direction', 'Direction', 'awa'),
      equipe('rh', 'Ressources humaines', 'binta', 'awa'),
      equipe('paie', 'Paie', 'celestin', 'binta'),
      equipe('finance', 'Finance', 'dara', 'awa'),
    ])

    const direction = trouver(arbre.racines, 'direction')
    expect(direction.enfants.map((enfant) => enfant.id)).toEqual(['finance', 'rh'])
    expect(trouver(direction.enfants, 'rh').enfants.map((enfant) => enfant.id)).toEqual(['paie'])
    expect(arbre.total).toBe(4)
    expect(arbre.liens).toBe(3)
  })

  it('ne suppose pas de lien si le responsable direct ne dirige aucune équipe', () => {
    const arbre = construireArbreEquipes([
      equipe('atelier', 'Atelier', 'awa'),
      equipe('service', 'Service', 'binta', 'responsable-sans-equipe'),
    ])

    expect(arbre.racines.map((noeud) => noeud.id)).toEqual(['atelier', 'service'])
    expect(trouver(arbre.racines, 'service').lienHierarchique.type).toBe('sans-equipe-superieure')
    expect(arbre.liens).toBe(0)
  })

  it('laisse le lien non résolu si plusieurs équipes partagent ce responsable', () => {
    const arbre = construireArbreEquipes([
      equipe('direction-a', 'Direction A', 'awa'),
      equipe('direction-b', 'Direction B', 'awa'),
      equipe('rh', 'Ressources humaines', 'binta', 'awa'),
    ])

    const rh = trouver(arbre.racines, 'rh')
    expect(rh.lienHierarchique).toEqual({
      type: 'ambigue',
      equipesCandidates: ['direction-a', 'direction-b'],
    })
    expect(arbre.liens).toBe(0)
  })

  it('garde les équipes sans chef visibles sans leur inventer de parent', () => {
    const arbre = construireArbreEquipes([
      { id: 'sans-chef', name: 'Équipe à compléter', leader_employee_id: null, leader: null },
    ])

    expect(arbre.racines).toHaveLength(1)
    expect(arbre.racines[0].lienHierarchique.type).toBe('sans-responsable')
  })

  it('écarte toute boucle rencontrée tout en conservant un enfant rattaché à une racine de cette boucle', () => {
    const arbre = construireArbreEquipes([
      equipe('a', 'Équipe A', 'awa', 'binta'),
      equipe('b', 'Équipe B', 'binta', 'awa'),
      equipe('c', 'Équipe C', 'celestin', 'awa'),
    ])

    expect(arbre.racines).toHaveLength(2)
    expect(arbre.racines.filter((noeud) => ['a', 'b'].includes(noeud.id))
      .every((noeud) => noeud.lienHierarchique.type === 'boucle-ecartee')).toBe(true)
    expect(trouver(arbre.racines, 'a').enfants.map((noeud) => noeud.id)).toEqual(['c'])
    expect(arbre.liens).toBe(1)
  })
})
