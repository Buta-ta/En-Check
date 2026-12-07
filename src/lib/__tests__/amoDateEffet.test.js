import { describe, it, expect } from 'vitest'
import { couvertureApplicable, premierJourDuMois } from '../amoDateEffet'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *
 *   1. UNE COUVERTURE NON DATÉE S'APPLIQUE. C'est l'état de toutes les lignes
 *      existantes. La traiter comme « jamais » supprimerait des retenues en
 *      place — la faille n°3 du dépôt, à l'envers.
 *   2. UNE COUVERTURE FUTURE NE SE RETIENT PAS. C'est l'objet du chantier :
 *      prélever pour une assurance qui n'existe pas encore.
 *   3. LA BORNE EST LE 1er DU MOIS, pas le jour d'édition du bulletin.
 *   4. AUCUN DÉCALAGE DE FUSEAU : la comparaison est textuelle.
 */

describe('1. Le mois de paie ramené au 1er', () => {
  it('accepte une date de période complète', () => {
    expect(premierJourDuMois('2027-01-15')).toBe('2027-01-01')
    expect(premierJourDuMois('2026-03-01')).toBe('2026-03-01')
  })

  it('accepte un objet Date', () => {
    expect(premierJourDuMois(new Date('2027-06-20T00:00:00Z'))).toBe('2027-06-01')
  })

  it('rend null sur une valeur inutilisable, au lieu d’inventer un mois', () => {
    expect(premierJourDuMois(null)).toBeNull()
    expect(premierJourDuMois('')).toBeNull()
    expect(premierJourDuMois('n’importe quoi')).toBeNull()
  })
})

describe('2. Couverture non datée : elle s’applique', () => {
  it('sans date d’effet, la retenue a lieu — comme avant', () => {
    const r = couvertureApplicable(null, '2026-11-30')
    expect(r.appliquee).toBe(true)
    expect(r.raison).toMatch(/non datée/)
  })

  it('une chaîne vide vaut non datée (pas « jamais »)', () => {
    expect(couvertureApplicable('', '2026-11-30').appliquee).toBe(true)
  })
})

describe('3. Une couverture FUTURE ne se retient pas', () => {
  it('police au 1er janvier 2027, paie de novembre 2026 : refusée', () => {
    const r = couvertureApplicable('2027-01-01', '2026-11-30')
    expect(r.appliquee).toBe(false)
    expect(r.raison).toMatch(/2027-01/)
    expect(r.raison).toMatch(/2026-11/)
  })

  it('police au 15 janvier 2027, paie de janvier 2027 : appliquée (borne au 1er)', () => {
    // La retenue porte sur le MOIS, pas sur le jour : une police qui prend
    // effet le 15 est en vigueur pour la paie de janvier.
    expect(couvertureApplicable('2027-01-15', '2027-01-31').appliquee).toBe(true)
  })

  it('police au 31 janvier 2027, paie de janvier 2027 : appliquée', () => {
    expect(couvertureApplicable('2027-01-31', '2027-01-01').appliquee).toBe(true)
  })

  it('police au 1er février 2027, paie de janvier 2027 : refusée', () => {
    expect(couvertureApplicable('2027-02-01', '2027-01-31').appliquee).toBe(false)
  })
})

describe('4. Le mois d’effet exact est le point le plus glissant', () => {
  it('police au 1er du mois payé : appliquée, et la raison le dit', () => {
    const r = couvertureApplicable('2027-03-01', '2027-03-31')
    expect(r.appliquee).toBe(true)
    expect(r.raison).toMatch(/mois payé/)
  })

  it('un jour avant et un jour après changent la décision', () => {
    expect(couvertureApplicable('2026-12-31', '2027-01-31').appliquee).toBe(true)
    expect(couvertureApplicable('2027-01-02', '2026-12-31').appliquee).toBe(false)
  })
})

describe('5. Sans mois de paie, on ne supprime pas la retenue par accident', () => {
  it('applique, et déclare que le filtre n’a pas pu jouer', () => {
    const r = couvertureApplicable('2027-05-01', null)
    expect(r.appliquee).toBe(true)
    expect(r.raison).toMatch(/mois de paie inconnu/)
  })
})
