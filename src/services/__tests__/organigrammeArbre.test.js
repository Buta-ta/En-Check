// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  cleDepartement,
  comparerPersonnes,
  construireArbre,
  construireIndex,
  chefDe,
  cheminHierarchique,
  creeraitUneBoucle,
  descendantsDe,
  libelleNiveau,
  pairsDe,
  profondeurDe,
} from '../../lib/organigrammeArbre'

const personne = (id, extra = {}) => ({
  id,
  first_name: id,
  last_name: 'Test',
  enterprise_id: 'e1',
  is_active: true,
  manager_employee_id: null,
  department: 'Pharmacie',
  ...extra,
})

//  La vraie structure de Pharmacie Blanche Gomes au 12/12/2026 : six personnes,
//  un seul département, aucun chef. C'est le cas qui a déclenché le chantier.
const pharmacie = [
  personne('junior', { first_name: 'Junior', last_name: 'MANSTIAMINA' }),
  personne('lavie', { first_name: 'La vie', last_name: 'MOKONO' }),
  personne('mercia', { first_name: 'Mercia', last_name: 'MAYOUMA' }),
  personne('reine', { first_name: 'Reine', last_name: 'LOCKO' }),
  personne('sara', { first_name: 'Sara', last_name: 'BALANDILA' }),
  personne('welcome', { first_name: 'Welcome', last_name: 'MADEDE' }),
]

describe('l’arbre de l’organigramme', () => {
  describe('la clé de département', () => {
    it('ignore la casse, les accents et les espaces superflus', () => {
      expect(cleDepartement('  Pharmacie  ')).toBe('pharmacie')
      expect(cleDepartement('PHARMACIE')).toBe('pharmacie')
      expect(cleDepartement('Épicerie du Port')).toBe('epicerie du port')
      expect(cleDepartement('Epicerie  du port')).toBe('epicerie du port')
    })

    it('rend une chaîne vide pour un département absent', () => {
      expect(cleDepartement(null)).toBe('')
      expect(cleDepartement(undefined)).toBe('')
      expect(cleDepartement('   ')).toBe('')
    })
  })

  describe('les six personnes de Pharmacie, sans chef', () => {
    const { index, sections, sansDepartement } = construireArbre(pharmacie)

    it('les range dans une seule colonne « Pharmacie »', () => {
      expect(sections).toHaveLength(1)
      expect(sections[0].titre).toBe('Pharmacie')
      expect(sections[0].noeuds).toHaveLength(6)
      expect(sansDepartement.noeuds).toHaveLength(0)
    })

    it('les reconnaît comme racines et comme pairs', () => {
      const junior = index.parId.get('junior')
      expect(cheminHierarchique(index, junior)).toHaveLength(0)
      expect(profondeurDe(index, junior)).toBe(0)
      expect(pairsDe(index, junior).map((p) => p.id).sort()).toEqual(
        ['lavie', 'mercia', 'reine', 'sara', 'welcome'],
      )
    })
  })

  describe('un chef, puis ses gens', () => {
    const equipe = [
      personne('junior', { first_name: 'Junior' }),
      personne('lavie', { first_name: 'La vie', manager_employee_id: 'junior' }),
      personne('mercia', { first_name: 'Mercia', manager_employee_id: 'junior' }),
      personne('sara', { first_name: 'Sara', manager_employee_id: 'mercia' }),
    ]
    const { index, sections } = construireArbre(equipe)

    it('ne garde qu’une racine : Junior', () => {
      expect(sections[0].noeuds).toHaveLength(1)
      expect(sections[0].noeuds[0].personne.id).toBe('junior')
      expect(sections[0].noeuds[0].enfants).toHaveLength(2)
    })

    it('calcule la profondeur : le niveau se lit, il ne se stocke pas', () => {
      expect(profondeurDe(index, index.parId.get('junior'))).toBe(0)
      expect(profondeurDe(index, index.parId.get('lavie'))).toBe(1)
      expect(profondeurDe(index, index.parId.get('sara'))).toBe(2)
    })

    it('donne le bon libellé de niveau', () => {
      expect(libelleNiveau(0)).toBe('Direction')
      expect(libelleNiveau(1)).toBe('Responsable')
      expect(libelleNiveau(2)).toBe('Chef d’équipe')
      expect(libelleNiveau(3)).toBe('Niveau 4')
    })

    it('liste les subordonnés à tous les étages', () => {
      expect(descendantsDe(index, index.parId.get('junior')).map((p) => p.id).sort())
        .toEqual(['lavie', 'mercia', 'sara'])
      expect(descendantsDe(index, index.parId.get('sara'))).toEqual([])
    })

    it('donne les pairs : ceux du même chef, jamais soi-même', () => {
      expect(pairsDe(index, index.parId.get('lavie')).map((p) => p.id)).toEqual(['mercia'])
      expect(pairsDe(index, index.parId.get('junior'))).toEqual([])
    })

    it('trouve le chemin du plus haut au plus proche', () => {
      expect(cheminHierarchique(index, index.parId.get('sara')).map((p) => p.id))
        .toEqual(['junior', 'mercia'])
    })
  })

  describe('les boucles impossibles', () => {
    const equipe = [
      personne('a', { first_name: 'A' }),
      personne('b', { first_name: 'B', manager_employee_id: 'a' }),
      personne('c', { first_name: 'C', manager_employee_id: 'b' }),
    ]
    const { index } = construireArbre(equipe)

    it('refuse de mettre un chef sous son propre subordonné', () => {
      // Se faire chef de A quand C dépend de A : A → C → B → A, une boucle.
      expect(creeraitUneBoucle(index, 'a', 'c')).toBe(true)
      expect(creeraitUneBoucle(index, 'b', 'c')).toBe(true)
    })

    it('refuse qu’une personne soit son propre chef', () => {
      expect(creeraitUneBoucle(index, 'a', 'a')).toBe(true)
    })

    it('accepte un chef latéral, hors de la chaîne', () => {
      expect(creeraitUneBoucle(index, 'c', 'a')).toBe(false)
    })

    it('ne boucle pas à l’affichage sur des données déjà cycliques', () => {
      const cycle = [
        personne('x', { first_name: 'X', manager_employee_id: 'y' }),
        personne('y', { first_name: 'Y', manager_employee_id: 'x' }),
      ]
      const resultat = construireArbre(cycle)
      const total = resultat.sections.reduce((n, section) => n + section.noeuds.length, 0)
      expect(total).toBeGreaterThan(0)
      expect(cheminHierarchique(resultat.index, resultat.index.parId.get('x')).length)
        .toBeLessThanOrEqual(2)
    })
  })

  describe('le tri entre pairs', () => {
    it('respecte org_sort_order, puis le nom', () => {
      const liste = [
        personne('z', { first_name: 'Zoé', org_sort_order: 1 }),
        personne('a', { first_name: 'Ana', org_sort_order: 2 }),
        personne('m', { first_name: 'Max' }),
      ].sort(comparerPersonnes)
      expect(liste.map((p) => p.id)).toEqual(['z', 'a', 'm'])
    })

    it('ne laisse pas un sans-ordre passer devant un ordre réglé', () => {
      const liste = [personne('sans'), personne('avec', { org_sort_order: 9 })].sort(comparerPersonnes)
      expect(liste.map((p) => p.id)).toEqual(['avec', 'sans'])
    })
  })

  describe('le département comme cadre', () => {
    const mixte = [
      personne('patron', { first_name: 'Patron', department: 'Direction' }),
      //  Un chef de Pharmacie rattaché au patron de Direction : il reste sous
      //  lui, même si son département diffère. Le rattachement prime.
      personne('chef', { first_name: 'Chef', department: 'Pharmacie', manager_employee_id: 'patron' }),
      personne('agent', { first_name: 'Agent', department: 'Pharmacie', manager_employee_id: 'chef' }),
      personne('sans', { first_name: 'Sans', department: null }),
    ]

    it('range chacun dans SA colonne, chef d’un autre département ou pas', () => {
      const { sections, sansDepartement } = construireArbre(mixte)
      //  Le patron est en Direction, le chef et son agent en Pharmacie. Deux
      //  colonnes, et chacun chez soi : c'est le département qui fait le cadre,
      //  pas la racine de l'arbre — sinon tout tomberait dans une seule colonne,
      //  puisqu'une entreprise a rarement plus d'un directeur.
      expect(sections.map((s) => s.titre)).toEqual(['Direction', 'Pharmacie'])
      expect(sections[0].noeuds[0].personne.id).toBe('patron')
      //  Le chef de Pharmacie a un chef, mais ailleurs : il devient une ENTRÉE
      //  de sa colonne, et sa carte le signale.
      expect(sections[1].noeuds[0].personne.id).toBe('chef')
      expect(sections[1].noeuds[0].rattacheAilleurs).toBe(true)
      expect(sections[1].noeuds[0].enfants[0].personne.id).toBe('agent')
      expect(sections[1].noeuds[0].enfants[0].rattacheAilleurs).toBe(false)
      //  Sa profondeur reste calculée sur la CHAÎNE réelle, pas sur la colonne.
      expect(sections[1].noeuds[0].profondeur).toBe(1)
      expect(sansDepartement.noeuds[0].personne.id).toBe('sans')
    })

    it('laisse les sections vides en dernier', () => {
      const { sansDepartement } = construireArbre(mixte)
      expect(sansDepartement.titre).toBe('')
      expect(sansDepartement.noeuds).toHaveLength(1)
    })

    it('sait aussi rendre un seul arbre, sans cadre', () => {
      const { arbre, sections } = construireArbre(mixte, { grouperParDepartement: false })
      expect(sections).toEqual([])
      expect(arbre).toHaveLength(2) // patron, et la personne sans département
    })
  })

  it('ignore un chef qui n’appartient pas au périmètre', () => {
    const { index } = construireArbre([personne('a', { manager_employee_id: 'absent' })])
    expect(chefDe(index, index.parId.get('a'))).toBeNull()
  })
})
