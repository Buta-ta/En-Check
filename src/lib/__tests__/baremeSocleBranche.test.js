// src/lib/__tests__/baremeSocleBranche.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BARÈME HEBDO LIT LE SOCLE (et retombe juste)
// ═══════════════════════════════════════════════════════════════════════════
// On branche le socle sur le seul calcul qui tourne à chaque bulletin : le
// barème des heures supplémentaires. Ces tests fixent ce que le calcul DONNE
// — et ce qu'il avoue quand il n'a pas pu lire la base.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { baremeAvecSocle } from '../baremeSocleBranche'
import { reglesPays, DOMAINE_HS, DOMAINE_TEMPS } from '../conformiteTempsTravail'

const reglesBJ = [
  ...reglesPays('BJ', DOMAINE_TEMPS),
  ...reglesPays('BJ', DOMAINE_HS),
]

const SOURCE_LUE = {
  cle: 'code_travail_bj',
  reference: 'Loi n° 98-004 du 27 janvier 1998 — articles 142, 147',
  preuve: 'LU',
}
const LIEN_FONDEMENT = {
  sourceId: 'uuid-code', countryCode: 'BJ', role: 'fondement', article: 'art. 147',
  sourceVersion: 'loi-98-004', proofStatus: 'text_read', applicability: 'established',
  supportType: 'official_copy', independenceStatus: 'unknown', versionStatus: 'in_force_confirmed',
  effectiveFrom: '2026-01-01', effectiveTo: null, amendmentStatus: 'none_confirmed',
  humanReviewStatus: 'approved_for_scope', reviewedBy: 'fixture-reviewer', reviewedAt: '2026-01-02', reviewScope: 'fixture only',
  source: SOURCE_LUE,
}
const liens = (cle) => ({ [cle]: [LIEN_FONDEMENT] })

describe('1. Sans socle, le barème reste celui de la fiche pays', () => {
  it('40 h et 12 % — comme avant le branchement', () => {
    const b = baremeAvecSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.seuilHebdo).toBe(40)
    expect(b.tauxPalier1).toBe(12)
    expect(b.origineSocle).toBe(0)
  })

  it('la phrase dit que le socle ne reprend pas ces clés', () => {
    const b = baremeAvecSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.phrase).toContain('le socle ne reprend pas')
  })
})

describe('2. ⭐ Le socle l’emporte quand il est fondé et plus récent', () => {
  it('une majoration passée à 15 % dans le socle change le barème', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      liensSourcesParCle: liens('majoration_41_48'),
      socleParCle: { majoration_41_48: { valeur: 15, unite: '%', articleCite: 'art. 148' } },
      sourcesParCle: { majoration_41_48: SOURCE_LUE },
    })
    expect(b.tauxPalier1).toBe(15)
    expect(b.desaccords).toHaveLength(1)
    expect(b.desaccords[0].cle).toBe('majoration_41_48')
    expect(b.phrase).toContain('c’est le socle qui s’applique')
  })

  it('la durée hebdomadaire aussi : 35 h dans le socle, 35 h au barème', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      liensSourcesParCle: liens('duree_hebdomadaire'),
      socleParCle: { duree_hebdomadaire: { valeur: 35, unite: 'h', articleCite: 'art. 142' } },
      sourcesParCle: { duree_hebdomadaire: SOURCE_LUE },
    })
    expect(b.seuilHebdo).toBe(35)
  })

  it('une valeur identique ne crée pas de désaccord', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      liensSourcesParCle: liens('majoration_41_48'),
      socleParCle: { majoration_41_48: { valeur: 12, unite: '%', articleCite: 'art. 147' } },
      sourcesParCle: { majoration_41_48: SOURCE_LUE },
    })
    expect(b.desaccords).toHaveLength(0)
    expect(b.tauxPalier1).toBe(12)
    expect(b.origineSocle).toBeGreaterThan(0)
  })
})

describe('3. 🔴 Une valeur du socle non fondée ne change RIEN', () => {
  it('sans source, le barème garde la fiche pays et signale le désaccord', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      socleParCle: { majoration_41_48: { valeur: 99, unite: '%' } },
    })
    expect(b.tauxPalier1).toBe(12)
    expect(b.desaccords).toHaveLength(1)
    expect(b.desaccords[0].etat).toBe('desaccord')
  })

  it('une source NON_LU ne fonde pas davantage', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      socleParCle: { majoration_41_48: { valeur: 99, unite: '%' } },
      sourcesParCle: { majoration_41_48: { ...SOURCE_LUE, preuve: 'NON_LU' } },
    })
    expect(b.tauxPalier1).toBe(12)
  })
})

describe('4. ⚠️ Une lecture en panne ne casse pas la paie, mais elle se voit', () => {
  it('le barème retombe sur la fiche pays', () => {
    const b = baremeAvecSocle({
      pays: 'BJ', reglesPays: reglesBJ, lectureSocle: 'erreur',
      motifLecture: 'délai dépassé',
    })
    expect(b.seuilHebdo).toBe(40)
    expect(b.tauxPalier1).toBe(12)
  })

  it('⚠️ et le résultat DIT que la base n’a pas été lue', () => {
    const b = baremeAvecSocle({
      pays: 'BJ', reglesPays: reglesBJ, lectureSocle: 'erreur', motifLecture: 'délai dépassé',
    })
    expect(b.socleIllisible).toBe(true)
    expect(b.phrase).toContain('n’a pas pu être lu')
    expect(b.phrase).toContain('délai dépassé')
    expect(b.phrase).toContain('ne peut pas dire si les deux concordent')
  })

  it('la panne est distinguishable d’un socle muet', () => {
    const muet = baremeAvecSocle({ pays: 'BJ', reglesPays: reglesBJ })
    const panne = baremeAvecSocle({ pays: 'BJ', reglesPays: reglesBJ, lectureSocle: 'erreur' })
    expect(muet.socleIllisible).toBe(false)
    expect(panne.socleIllisible).toBe(true)
    expect(muet.phrase).not.toBe(panne.phrase)
  })
})

describe('5. Aucun barème à zéro par accident', () => {
  it('⚠️ une clé du socle à valeur nulle n’écrase pas la fiche pays', () => {
    const b = baremeAvecSocle({
      pays: 'BJ',
      reglesPays: reglesBJ,
      socleParCle: { majoration_41_48: { valeur: null, unite: '%' } },
      sourcesParCle: { majoration_41_48: SOURCE_LUE },
    })
    //  Un barème à 0 % rendrait toute majoration « conforme » : c'est le pire
    //  résultat possible, et c'est exactement ce qu'un `Number(null) === 0`
    //  aurait produit.
    expect(b.tauxPalier1).toBe(12)
  })
})
