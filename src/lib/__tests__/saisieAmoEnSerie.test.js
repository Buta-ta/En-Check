import { describe, it, expect } from 'vitest'
import {
  tarifReference,
  etatDesSalaries,
  valeursCommunesDepuis,
  validerCommunes,
  preparerLot,
  TARIF_ADULTE,
  TARIF_ENFANT,
  PART_MIN,
  AYANTS_MAX,
} from '../saisieAmoEnSerie'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT — dans l'ordre du coût
 *
 *   1. ON N'ÉCRASE PAS UNE COUVERTURE DÉJÀ CHIFFRÉE. C'est la règle du dépôt
 *      depuis le round 102 : une prime négociée ne redevient pas la prime
 *      « par défaut » parce qu'un bouton dit « tous ».
 *   2. ON NE RÉPARE PAS EN SILENCE. 70 % de part employeur, 9 ayants droit,
 *      prime négative : le lot est REFUSÉ avec sa raison, pas borné.
 *   3. LE TARIF DE RÉFÉRENCE EST CALCULÉ, PAS DEVINÉ : 16 000 + 9 000 par
 *      ayant droit, plafonné à 4 (art. 10).
 *   4. UNE COUVERTURE NON DATÉE N'EST PAS DATÉE D'OFFICE. Le lot ne doit pas
 *      inventer une date d'effet.
 */

const salaries = [
  { id: 'e1', first_name: 'Awa', last_name: 'Diallo', matricule: 'M001' },
  { id: 'e2', first_name: 'Koffi', last_name: 'Mensah', matricule: 'M002' },
  { id: 'e3', first_name: 'Fatou', last_name: 'Sow', matricule: 'M003' },
]

describe('1. Le tarif de référence', () => {
  it('16 000 F pour le salarié seul', () => {
    expect(tarifReference(0)).toBe(16000)
    expect(tarifReference(0)).toBe(TARIF_ADULTE)
  })

  it('9 000 F par ayant droit', () => {
    expect(tarifReference(1)).toBe(25000)
    expect(tarifReference(2)).toBe(34000)
    expect(tarifReference(2)).toBe(TARIF_ADULTE + 2 * TARIF_ENFANT)
  })

  it('plafonne à 4 ayants droit (art. 10)', () => {
    expect(tarifReference(9)).toBe(TARIF_ADULTE + AYANTS_MAX * TARIF_ENFANT)
    expect(tarifReference(9)).toBe(tarifReference(4))
  })

  it('ne produit pas NaN sur une valeur absurde', () => {
    expect(tarifReference(null)).toBe(16000)
    expect(tarifReference('abc')).toBe(16000)
    expect(tarifReference(-3)).toBe(16000)
  })
})

describe('2. Qui doit être renseigné', () => {
  const amo = {
    e2: { prime_annuelle: '20000.00', part_employeur_pct: '85.00', nb_ayants_droit: 1 },
  }

  it('distingue les trois états', () => {
    const etats = etatDesSalaries(salaries, amo)
    expect(etats.map(e => e.etat)).toEqual([
      'aucune_couverture',
      'couvert',
      'aucune_couverture',
    ])
  })

  it('une couverture chiffrée n’est PAS candidate au lot par défaut', () => {
    const etats = etatDesSalaries(salaries, amo)
    const koffi = etats.find(e => e.id === 'e2')
    expect(koffi.peutRecevoir).toBe(false)
    expect(koffi.ecraserait).toBe(true)
  })

  it('une couverture sans prix EST candidate : elle doit être complétée', () => {
    const etats = etatDesSalaries(salaries, { e1: { prime_annuelle: null } })
    expect(etats.find(e => e.id === 'e1').peutRecevoir).toBe(true)
    expect(etats.find(e => e.id === 'e1').ecraserait).toBe(false)
  })
})

describe('3. Les valeurs communes déduites de l’existant', () => {
  it('reprend l’assureur et la police déjà saisis', () => {
    const v = valeursCommunesDepuis(salaries, {
      e1: { organisme: 'NSIA', police_reference: 'P-1' },
      e2: { organisme: 'NSIA', police_reference: 'P-1' },
    })
    expect(v.organisme).toBe('NSIA')
    expect(v.police_reference).toBe('P-1')
  })

  it('prend la valeur la plus fréquente, pas la dernière', () => {
    const v = valeursCommunesDepuis(salaries, {
      e1: { organisme: 'NSIA' },
      e2: { organisme: 'NSIA' },
      e3: { organisme: 'SUNU' },
    })
    expect(v.organisme).toBe('NSIA')
  })

  it('sans aucune couverture, ne devine aucun assureur', () => {
    const v = valeursCommunesDepuis(salaries, {})
    expect(v.organisme).toBe('')
    expect(v.police_reference).toBe('')
    expect(v.date_effet).toBe('')
  })

  it('la part employeur retombe sur 80 % quand rien n’existe', () => {
    expect(valeursCommunesDepuis(salaries, {}).part_employeur_pct).toBe('80')
    expect(valeursCommunesDepuis(salaries, {}).part_employeur_pct).toBe(String(PART_MIN))
  })
})

describe('4. La validation refuse, elle ne répare pas', () => {
  it('refuse une part employeur sous 80 %', () => {
    const v = validerCommunes({ part_employeur_pct: '70' })
    expect(v.ok).toBe(false)
    expect(v.erreurs[0]).toMatch(/inférieure à 80/)
    expect(v.erreurs[0]).toMatch(/art\. 10/)
  })

  it('refuse au-dessus de 100 %', () => {
    expect(validerCommunes({ part_employeur_pct: '120' }).ok).toBe(false)
  })

  it('accepte exactement 80 et 100', () => {
    expect(validerCommunes({ part_employeur_pct: '80' }).ok).toBe(true)
    expect(validerCommunes({ part_employeur_pct: '100' }).ok).toBe(true)
  })

  it('refuse une date illisible au lieu de la corriger', () => {
    const v = validerCommunes({ part_employeur_pct: '80', date_effet: '29/10/2025' })
    expect(v.ok).toBe(false)
    expect(v.erreurs[0]).toMatch(/AAAA-MM-JJ/)
  })

  it('accepte une date vide : la couverture sera non datée', () => {
    expect(validerCommunes({ part_employeur_pct: '80', date_effet: '' }).ok).toBe(true)
  })
})

describe('5. Le lot — ce qu’il écrit, ce qu’il protège', () => {
  const communes = {
    organisme: 'NSIA',
    police_reference: 'POL-2026-01',
    date_effet: '',
    part_employeur_pct: '80',
  }

  it('écrit une ligne par salarié sélectionné', () => {
    const lot = preparerLot({
      communes,
      lignes: [
        { id: 'e1', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 },
        { id: 'e2', inclusion: true, prime_annuelle: '25000', nb_ayants_droit: 1 },
        { id: 'e3', inclusion: false, prime_annuelle: '16000', nb_ayants_droit: 0 },
      ],
    })
    expect(lot.ok).toBe(true)
    expect(lot.ecritures).toHaveLength(2)
    expect(lot.ecritures[0]).toEqual({
      employee_id: 'e1',
      organisme: 'NSIA',
      police_reference: 'POL-2026-01',
      date_effet: null,          // ← vide reste vide, aucune date inventée
      part_employeur_pct: 80,
      nb_ayants_droit: 0,
      prime_annuelle: 16000,
    })
    expect(lot.ignorees).toHaveLength(1)
    expect(lot.ignorees[0].raison).toBe('non sélectionné')
  })

  it('PROTÈGE une couverture déjà chiffrée', () => {
    const lot = preparerLot({
      communes,
      lignes: [
        { id: 'e1', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 },
        { id: 'e2', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 },
      ],
      amoParSalarie: { e2: { prime_annuelle: '20000.00', part_employeur_pct: '85.00' } },
    })
    expect(lot.ok).toBe(true)
    expect(lot.ecritures.map(e => e.employee_id)).toEqual(['e1'])
    expect(lot.ignorees.find(i => i.id === 'e2').raison).toMatch(/protégée/)
  })

  it('la remplace SI ON LE DEMANDE, et dit ce qui change', () => {
    const lot = preparerLot({
      communes,
      ecraser: true,
      lignes: [{ id: 'e2', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 }],
      amoParSalarie: { e2: { prime_annuelle: '20000.00', part_employeur_pct: '85.00' } },
    })
    expect(lot.ok).toBe(true)
    expect(lot.ecritures).toHaveLength(1)
    expect(lot.remplacements).toHaveLength(1)
    expect(lot.remplacements[0].avant.prime_annuelle).toBe(20000)
    expect(lot.remplacements[0].apres.prime_annuelle).toBe(16000)
  })

  it('accepte une prime vide : elle restera non renseignée', () => {
    const lot = preparerLot({
      communes,
      lignes: [{ id: 'e1', inclusion: true, prime_annuelle: '', nb_ayants_droit: 0 }],
    })
    expect(lot.ok).toBe(true)
    expect(lot.ecritures[0].prime_annuelle).toBeNull()
  })

  it('refuse le lot entier si un ayant droit dépasse 4', () => {
    const lot = preparerLot({
      communes,
      lignes: [
        { id: 'e1', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 },
        { id: 'e2', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 9 },
      ],
    })
    expect(lot.ok).toBe(false)
    expect(lot.erreurs[0]).toMatch(/Ayants droit invalides/)
    // La ligne fautive n'est PAS écrite ; la bonne l'est, mais le lot reste
    // refusé : celui qui appelle décide de corriger et de relancer.
    expect(lot.ecritures.map(e => e.employee_id)).toEqual(['e1'])
  })

  it('refuse une prime négative', () => {
    const lot = preparerLot({
      communes,
      lignes: [{ id: 'e1', inclusion: true, prime_annuelle: '-5', nb_ayants_droit: 0 }],
    })
    expect(lot.ok).toBe(false)
    expect(lot.erreurs[0]).toMatch(/Prime invalide/)
  })

  it('refuse un lot vide en le disant', () => {
    const lot = preparerLot({ communes, lignes: [] })
    expect(lot.ok).toBe(false)
    expect(lot.erreurs[0]).toMatch(/Aucun salarié sélectionné/)
  })

  it('le lot entier est refusé si la part commune est illégale', () => {
    const lot = preparerLot({
      communes: { ...communes, part_employeur_pct: '50' },
      lignes: [{ id: 'e1', inclusion: true, prime_annuelle: '16000', nb_ayants_droit: 0 }],
    })
    expect(lot.ok).toBe(false)
    expect(lot.ecritures).toHaveLength(0)
  })
})
