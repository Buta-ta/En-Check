import { describe, it, expect } from 'vitest'
import {
  ETATS_AMO,
  arrondiFranc,
  partager,
  lireEtatAmo,
  resumerCouverture,
} from '../couvertureAmoEmployeur'

/**
 * ⚠️ TOUTES LES VALEURS ATTENDUES ICI ONT ÉTÉ CALCULÉES, PAS DEVINÉES.
 *
 *    Le risque de ce module est la règle d'arrondi : 16 000 / 12 = 1 333,33…
 *    et 80 % de cela vaut 1 066,666…, qui doit donner 1 067. Une troncature
 *    donnerait 1 066 et personne ne le verrait. Les tests portent donc sur
 *    le franc près, et sur le cas limite du demi-franc.
 */

describe('1. L’arrondi — celui de la base, pas celui de JavaScript', () => {
  it('arrondit au plus proche, et les demi-francs vers le haut', () => {
    expect(arrondiFranc(1066.6666666)).toBe(1067)
    expect(arrondiFranc(1066.4)).toBe(1066)
    expect(arrondiFranc(2.5)).toBe(3) // PostgreSQL : 3
    expect(arrondiFranc(3.5)).toBe(4)
    expect(arrondiFranc(0)).toBe(0)
  })

  it('ne rend pas « NaN » sur une valeur absurde', () => {
    expect(arrondiFranc(null)).toBe(0)
    expect(arrondiFranc(undefined)).toBe(0)
    expect(arrondiFranc(Number.NaN)).toBe(0)
  })
})

describe('2. Le partage 80/20 — la contre-épreuve du franc', () => {
  it('16 000 F/an donnent 1 067 F employeur et 267 F salarié', () => {
    const p = partager(16000, 80)
    expect(p.mensuelle).toBe(1333.33)
    expect(p.part_employeur).toBe(1067)
    expect(p.part_salariale).toBe(267)
  })

  it('le total des deux parts ne dépasse jamais la mensualité arrondie', () => {
    // 1 067 + 267 = 1 334 pour 1 333,33 : l'écart d'un franc est la somme de
    // deux arrondis au plus proche. On le CONSTATE au lieu de le nier.
    const p = partager(16000, 80)
    expect(Math.abs(p.part_employeur + p.part_salariale - p.mensuelle)).toBeLessThan(1)
  })

  it('90 % employeur : 1 200 F / 133 F', () => {
    const p = partager(16000, 90)
    expect(p.part_employeur).toBe(1200)
    expect(p.part_salariale).toBe(133)
  })

  it('100 % employeur : le salarié ne paie rien', () => {
    const p = partager(16000, 100)
    expect(p.part_employeur).toBe(1333)
    expect(p.part_salariale).toBe(0)
  })

  it('une prime absente ou nulle ne produit AUCUN partage', () => {
    expect(partager(null)).toBeNull()
    expect(partager(0)).toBeNull()
    expect(partager('')).toBeNull()
    expect(partager('abc')).toBeNull()
  })
})

describe('3. Les trois états — et ce qu’ils ne confondent pas', () => {
  it('aucune ligne : obligation non honorée', () => {
    const e = lireEtatAmo(null)
    expect(e.etat).toBe(ETATS_AMO.AUCUNE)
    expect(e.part_employeur).toBeNull()
  })

  it('ligne présente, prix absent : saisie incomplète, pas manquement', () => {
    const e = lireEtatAmo({ prime_annuelle: null, part_employeur_pct: 80 })
    expect(e.etat).toBe(ETATS_AMO.MONTANT_INCONNU)
    expect(e.etat).not.toBe(ETATS_AMO.AUCUNE)
  })

  it('prime reçue en chaîne par la base : convertie, pas ignorée', () => {
    const e = lireEtatAmo({ prime_annuelle: '16000.00', part_employeur_pct: '80.00' })
    expect(e.etat).toBe(ETATS_AMO.COUVERT)
    expect(e.prime_annuelle).toBe(16000)
    expect(e.part_employeur).toBe(1067)
  })

  it('prime vide (« ») vaut inconnue, jamais zéro', () => {
    const e = lireEtatAmo({ prime_annuelle: '', part_employeur_pct: 80 })
    expect(e.etat).toBe(ETATS_AMO.MONTANT_INCONNU)
  })

  it('un pourcentage absent retombe sur le plancher légal de 80 %', () => {
    const e = lireEtatAmo({ prime_annuelle: 16000 })
    expect(e.part_employeur_pct).toBe(80)
    expect(e.part_employeur).toBe(1067)
  })
})

describe('4. Le résumé employeur — ce qui reste à faire, chiffré', () => {
  const salaries = [
    { amo: null },                                              // sans couverture
    { amo: { prime_annuelle: 16000, part_employeur_pct: 80 } },  // couvert
    { amo: { prime_annuelle: null, part_employeur_pct: 80 } },   // prix inconnu
    { amo: null },                                              // sans couverture
  ]

  it('compte les trois états séparément', () => {
    const r = resumerCouverture(salaries)
    expect(r.total).toBe(4)
    expect(r.sansCouverture).toBe(2)
    expect(r.montantInconnu).toBe(1)
    expect(r.couverts).toBe(1)
  })

  it('chiffre l’exposition : 200 000 F par salarié non affilié (art. 25)', () => {
    const r = resumerCouverture(salaries)
    expect(r.expositionAmendes).toBe(400000)
  })

  it('les primes inconnues ne sont pas comptées dans les totaux mensuels', () => {
    const r = resumerCouverture(salaries)
    expect(r.totalPartPatronale).toBe(1067)
    expect(r.totalPartSalariale).toBe(267)
  })

  it('une liste vide ne divise rien et n’invente rien', () => {
    const r = resumerCouverture([])
    expect(r.total).toBe(0)
    expect(r.expositionAmendes).toBe(0)
    expect(r.totalPartPatronale).toBe(0)
  })
})
