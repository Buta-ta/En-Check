import { describe, it, expect } from 'vitest'
import {
  construireDeclaration,
  avertissementsDeclaration,
  AMENDE_ART25,
  AYANTS_MAX,
} from '../declarationAmo'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT — dans l'ordre du danger juridique
 *
 *   1. UNE PRIME INCONNUE N'EST JAMAIS COMPTÉE ZÉRO dans un total déclaré.
 *      Déclarer 0 F pour un salarié couvert est une fausse déclaration.
 *   2. UN SALARIÉ SANS COUVERTURE N'EST JAMAIS « DÉCLARÉ » — il est compté
 *      comme manquement, avec son amende.
 *   3. UNE LIGNE SANS POLICE EST SIGNALÉE : l'article 23 porte sur les polices.
 *   4. LES TOTAUX SONT ARRONDIS AU FRANC : une déclaration ne porte pas de
 *      centimes.
 */

const salaries = [
  { id: 'e1', first_name: 'Awa', last_name: 'Diallo', matricule: 'M001' },
  { id: 'e2', first_name: 'Koffi', last_name: 'Mensah', matricule: 'M002' },
  { id: 'e3', first_name: 'Fatou', last_name: 'Sow', matricule: 'M003' },
  { id: 'e4', first_name: 'Ibrahim', last_name: 'Traoré', matricule: 'M004' },
]

describe('1. Une prime inconnue n’est jamais déclarée zéro', () => {
  const amo = {
    e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: 'P-1', organisme: 'NSIA' },
    e2: { prime_annuelle: null, part_employeur_pct: '80.00', police_reference: 'P-2', organisme: 'NSIA' },
  }

  it('le salarié à prime inconnue sort de la liste chiffrée', () => {
    const d = construireDeclaration(salaries.slice(0, 2), amo, {})
    expect(d.lignes).toHaveLength(1)
    expect(d.lignes[0].id).toBe('e1')
    expect(d.primeNonRenseignee).toHaveLength(1)
    expect(d.primeNonRenseignee[0].id).toBe('e2')
  })

  it('son absence du total est dite, pas silencieuse', () => {
    const d = construireDeclaration(salaries.slice(0, 2), amo, {})
    expect(d.totaux.prime_annuelle).toBe(16000) // pas 16000 + 0, mais 16000 seul
    expect(d.complet).toBe(false)
    const a = avertissementsDeclaration(d)
    expect(a.some(x => /sans prime saisie/.test(x.texte))).toBe(true)
    expect(a.find(x => /sans prime saisie/.test(x.texte)).texte).toMatch(/pas nul/)
  })

  it('le montant inconnu n’apparaît dans AUCUN total', () => {
    const d = construireDeclaration(salaries.slice(0, 2), amo, {})

    // La contre-épreuve : je calcule ce que SERAIENT les totaux si la prime
    // inconnue était comptée comme zéro puis comme le tarif de référence.
    const siZero = 16000                       // seule la prime connue
    const siReference = 16000 + 16000          // + une deuxième prime inventée
    const siZeroPart = 1067                    // part employeur d'une seule prime
    const siReferencePart = 1067 + 1067

    expect(d.totaux.prime_annuelle).toBe(siZero)
    expect(d.totaux.prime_annuelle).not.toBe(siReference)
    expect(d.totaux.part_employeur_mensuelle).toBe(siZeroPart)
    expect(d.totaux.part_employeur_mensuelle).not.toBe(siReferencePart)

    // Et le salarié concerné n'apparaît QUE dans la liste des non-chiffrés.
    expect(d.lignes.map(l => l.id)).toEqual(['e1'])
  })
})

describe('2. Un salarié sans couverture est un manquement, pas une ligne', () => {
  const amo = {
    e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: 'P-1' },
  }

  it('il est compté séparément et jamais déclaré', () => {
    const d = construireDeclaration(salaries, amo, {})
    expect(d.lignes).toHaveLength(1)
    expect(d.sansCouverture).toHaveLength(3)
    expect(d.totaux.nonAffilies).toBe(3)
  })

  it('son exposition est chiffrée à 200 000 F par tête (art. 25)', () => {
    const d = construireDeclaration(salaries, amo, {})
    expect(d.totaux.exposition_amendes).toBe(3 * AMENDE_ART25)
    expect(d.totaux.exposition_amendes).toBe(600000)
  })

  it('invite à vérifier plutôt que de conclure à une amende', () => {
    const d = construireDeclaration(salaries, amo, {})
    const a = avertissementsDeclaration(d).find(x => x.gravite === 'manquement')
    expect(a.texte).toMatch(/sans couverture AMO enregistrée/)
    expect(a.texte).not.toMatch(/600.?000/)
  })

  it('aucune couverture du tout : rien à transmettre, et c’est DIT', () => {
    const d = construireDeclaration(salaries, {}, {})
    expect(d.exportable).toBe(false)
    expect(d.totaux.declarables).toBe(0)
    expect(avertissementsDeclaration(d).some(x => /rien à transmettre/.test(x.texte))).toBe(true)
  })
})

describe('3. Une ligne sans police est signalée (art. 23)', () => {
  it('la ligne reste déclarée, mais signalée', () => {
    const d = construireDeclaration(
      [salaries[0]],
      { e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: null } },
      {},
    )
    expect(d.lignes).toHaveLength(1)          // elle n'est pas supprimée
    expect(d.policeManquante).toHaveLength(1) // mais elle est signalée
    const a = avertissementsDeclaration(d).find(x => /référence de police/.test(x.texte))
    expect(a).toBeTruthy()
    expect(a.texte).toMatch(/article 23/)
  })

  it('avec sa référence, aucun avertissement de police', () => {
    const d = construireDeclaration(
      [salaries[0]],
      { e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: 'P-9' } },
      {},
    )
    expect(d.policeManquante).toHaveLength(0)
    expect(avertissementsDeclaration(d).some(x => /référence de police/.test(x.texte))).toBe(false)
  })
})

describe('4. Les totaux — arrondis au franc, jamais de centimes', () => {
  it('16 000 F/an donnent des parts annuelles distinctes des arrondis mensuels', () => {
    const d = construireDeclaration(
      [salaries[0]],
      { e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: 'P' } },
      {},
    )
    expect(d.totaux.part_employeur_mensuelle).toBe(1067)
    expect(d.totaux.part_salariale_mensuelle).toBe(267)
    expect(d.totaux.part_employeur_annuelle).toBe(12800) // 80 % de la prime annuelle
    expect(d.totaux.part_salariale_annuelle).toBe(3200)  // solde de la prime annuelle
  })

  it('les montants sont des entiers', () => {
    const d = construireDeclaration(
      salaries,
      {
        e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', police_reference: 'P' },
        e2: { prime_annuelle: '16000.00', part_employeur_pct: '90.00', police_reference: 'P' },
      },
      {},
    )
    for (const v of Object.values(d.totaux)) {
      expect(Number.isInteger(v)).toBe(true)
    }
  })

  it('les ayants droit sont plafonnés à 4 (art. 10)', () => {
    const d = construireDeclaration(
      [salaries[0]],
      { e1: { prime_annuelle: '16000.00', part_employeur_pct: '80.00', nb_ayants_droit: 9 } },
      {},
    )
    expect(d.totaux.ayantsDroit).toBe(AYANTS_MAX)
    expect(d.lignes[0].nb_ayants_droit).toBe(4)
  })
})

describe('5. La période est portée par le document', () => {
  it('les bornes saisies sont reprises telles quelles', () => {
    const d = construireDeclaration([], {}, { debut: '2026-10-01', fin: '2026-10-31', entreprise: 'EN-NOUS' })
    expect(d.periode.debut).toBe('2026-10-01')
    expect(d.periode.fin).toBe('2026-10-31')
    expect(d.entreprise).toBe('EN-NOUS')
  })

  it('sans période, rien n’est inventé', () => {
    const d = construireDeclaration([], {}, {})
    expect(d.periode.debut).toBeNull()
    expect(d.periode.fin).toBeNull()
  })
})
