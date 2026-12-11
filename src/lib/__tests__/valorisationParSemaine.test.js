import { describe, it, expect } from 'vitest'
import {
  valoriserSemaineParSemaine,
  lignesBulletinHeuresComplementaires,
} from '../valorisationHeuresComplementaires'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 193 — UNE PÉRIODE QUI CHANGE DE TAUX EN COURS DE MOIS
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE DÉFAUT QUE CE FICHIER FERME. Le round 191 lisait le taux à la FIN de
//    la période, et l'appliquait à tout le mois. Un taux entré en vigueur le
//    20 régissait donc les heures du 3 — des heures payées selon une règle
//    qui n'existait pas encore quand elles ont été faites.
//
//    La marque `partiel` le signalait sans le corriger. Ici, on découpe.
// ═══════════════════════════════════════════════════════════════════════════

const CONVENTION = {
  id: 't1',
  taux: 10,
  nature: 'convention',
  source_reference: 'Convention collective du 17 mai 2005',
  source_preuve: 'LU',
  article_cite: 'art. 66',
  date_effet: '2026-01-01',
  source_lu_le: '2026-01-05',
}

const RECISION = {
  ...CONVENTION,
  id: 't2',
  taux: 15,
  date_effet: '2026-03-16',
  source_reference: 'Avenant de branche du 2 mars 2026',
  article_cite: 'art. 12',
  source_lu_le: '2026-03-20',
}

//  Mars 2026 : lundis 2, 9, 16, 23.
const MARS = [
  { lundi: '2026-03-02', complementaires: 2 },
  { lundi: '2026-03-09', complementaires: 2 },
  { lundi: '2026-03-16', complementaires: 2 },
  { lundi: '2026-03-23', complementaires: 2 },
]

describe('1. 🔴 Deux taux dans le mois = deux lignes, chacune à SA date', () => {
  const v = valoriserSemaineParSemaine({
    semaines: MARS, tauxHoraire: 1000, historique: [CONVENTION, RECISION],
  })

  it('le montant est la somme des deux régimes, pas 8 h au taux de fin', () => {
    //  4 h à 10 % → 4 400 ; 4 h à 15 % → 4 600 ; total 9 000.
    //  L'ancien calcul aurait fait 8 × 1000 × 1,15 = 9 200.
    expect(v.montant).toBe(9000)
  })

  it('deux tranches, dans l’ordre chronologique', () => {
    expect(v.tranches).toHaveLength(2)
    expect(v.tranches[0].taux).toBe(10)
    expect(v.tranches[1].taux).toBe(15)
  })

  it('chaque tranche nomme ses semaines', () => {
    expect(v.tranches[0].semaines).toEqual(['2026-03-02', '2026-03-09'])
    expect(v.tranches[1].semaines).toEqual(['2026-03-16', '2026-03-23'])
  })

  it('chaque tranche porte SA source et SON article', () => {
    expect(v.tranches[0].source.article).toBe('art. 66')
    expect(v.tranches[1].source.article).toBe('art. 12')
  })

  it('`partiel` est vrai : la période ne tient pas sous un seul taux', () => {
    expect(v.partiel).toBe(true)
  })
})

describe('2. Un seul taux : une seule ligne, et rien ne change', () => {
  const v = valoriserSemaineParSemaine({
    semaines: MARS, tauxHoraire: 1000, historique: [CONVENTION],
  })

  it('8 h à 10 % → 8 800', () => {
    expect(v.montant).toBe(8800)
    expect(v.tranches).toHaveLength(1)
  })

  it('`partiel` est faux', () => {
    expect(v.partiel).toBe(false)
  })
})

describe('3. ⚠️ Une semaine antérieure au premier taux n’est pas versée', () => {
  const v = valoriserSemaineParSemaine({
    semaines: [
      { lundi: '2025-12-01', complementaires: 3 },
      { lundi: '2026-03-02', complementaires: 2 },
    ],
    tauxHoraire: 1000,
    historique: [CONVENTION],
  })

  it('elle est comptée dans les heures non versées, pas oubliée', () => {
    expect(v.heuresNonVersees).toBe(3)
    expect(v.semainesNonVersees).toHaveLength(1)
    expect(v.semainesNonVersees[0].lundi).toBe('2025-12-01')
  })

  it('le reste est bien payé', () => {
    expect(v.montant).toBe(2200)
    expect(v.motif).toContain('ne sont pas versées')
  })
})

describe('4. 🔴 Un taux NON FONDÉ est refusé pour SA semaine seulement', () => {
  it('une révision dont la source n’a pas été lue ne s’applique pas', () => {
    const v = valoriserSemaineParSemaine({
      semaines: MARS, tauxHoraire: 1000,
      historique: [CONVENTION, { ...RECISION, source_preuve: 'NON_LU' }],
    })
    //  Les 4 h d'avril restent à 10 % ; les 4 h de la révision ne sont pas payées.
    expect(v.montant).toBe(4400)
    expect(v.heuresNonVersees).toBe(4)
    expect(v.semainesNonVersees[0].raison).toBe('taux_a_verifier')
  })
})

describe('5. Le bulletin : une ligne par taux, jamais une par semaine', () => {
  const v = valoriserSemaineParSemaine({
    semaines: MARS, tauxHoraire: 1000, historique: [CONVENTION, RECISION],
  })
  const lignes = lignesBulletinHeuresComplementaires(v)

  it('deux lignes pour deux taux', () => {
    expect(lignes).toHaveLength(2)
  })

  it('les montants s’additionnent au total', () => {
    expect(lignes.reduce((a, l) => a + l.amount, 0)).toBe(v.montant)
  })

  it('chaque ligne cite son article', () => {
    expect(lignes[0].source_taux.article).toBe('art. 66')
    expect(lignes[1].source_taux.article).toBe('art. 12')
  })

  it('🔴 rien de payable → aucune ligne, pas une ligne à zéro', () => {
    const rien = valoriserSemaineParSemaine({
      semaines: MARS, tauxHoraire: 1000, historique: [],
    })
    expect(lignesBulletinHeuresComplementaires(rien)).toHaveLength(0)
  })
})

describe('6. ⚠️ Un taux horaire inconnu ne produit aucun montant inventé', () => {
  const v = valoriserSemaineParSemaine({
    semaines: MARS, tauxHoraire: null, historique: [CONVENTION],
  })
  it('les heures sont comptées, le montant est zéro', () => {
    expect(v.montant).toBe(0)
    expect(v.heures).toBe(8)
    expect(v.raison).toBe('taux_horaire_inconnu')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE PIÈGE DU VOCABULAIRE — deux noms pour la même grandeur
// ═══════════════════════════════════════════════════════════════════════════
// `tauxApplicable` lit `valeur` / `dateEffet` ; la table rend `taux` /
// `date_effet`. Le piège est SILENCIEUX : une date d'effet absente ne lève
// rien, elle fait tomber la ligne au filtre et rend « aucun taux » — un
// résultat crédible et faux. Ces deux tests figent la normalisation.
describe('7. Les objets de la BASE sont acceptés tels quels', () => {
  it('`taux` / `date_effet` produisent le même montant que `valeur` / `dateEffet`', () => {
    const depuisBase = valoriserSemaineParSemaine({
      semaines: MARS,
      tauxHoraire: 1000,
      historique: [
        { id: 't1', taux: 10, nature: 'convention', source_reference: 'C', source_preuve: 'LU', article_cite: 'art. 66', date_effet: '2026-01-01' },
        { id: 't2', taux: 15, nature: 'convention', source_reference: 'A', source_preuve: 'LU', article_cite: 'art. 12', date_effet: '2026-03-16' },
      ],
    })
    expect(depuisBase.montant).toBe(9000)
    expect(depuisBase.tranches).toHaveLength(2)
  })

  it('🔴 ne pas normaliser rendrait « aucun taux » — un faux crédible', () => {
    //  Sans `dateEffet`, TOUTES les lignes tombent au filtre `dateEffet <= jour`.
    //  Le module ne lève pas : il paie zéro. C'est exactement le défaut qu'on
    //  vient de fermer, et ce test l'atteste sur la forme brute.
    const brut = { lundi: '2026-03-02', complementaires: 2 }
    const v = valoriserSemaineParSemaine({
      semaines: [brut, { lundi: '2026-03-16', complementaires: 2 }],
      tauxHoraire: 1000,
      historique: [{ id: 't1', taux: 10, date_effet: '2026-01-01', source_preuve: 'LU', source_reference: 'C', article_cite: 'art. 66', nature: 'convention' }],
    })
    //  La normalisation a eu lieu : les deux semaines sont couvertes.
    expect(v.heures).toBe(4)
    expect(v.montant).toBe(4400)
  })
})
