import { describe, it, expect } from 'vitest'
import {
  ETAPE, SENS, REFUS,
  sensDuChangement, verifierEnvoi, verifierApplication,
} from '../changementFondement'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 196 — ON NE RÉÉCRIT PAS LE PASSÉ
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE TEST N° 2 EST LE PLUS IMPORTANT : une date d'effet antérieure est
//    REFUSÉE, pas corrigée. C'est la décision du 24 octobre 2026 et elle ne
//    doit pas s'assouplir au premier besoin pressant.
// ═══════════════════════════════════════════════════════════════════════════

const CONVENTION = {
  nature: 'CONVENTION',
  reference: 'Convention collective de branche — commerce',
  article: 'art. 12',
  preuve: 'LU',
}
const AUJ = '2026-10-24'

describe('1. Le sens du changement', () => {
  it('15 % → 12 % est une BAISSE', () => {
    expect(sensDuChangement({ ancienTaux: 15, nouveauTaux: 12 })).toBe(SENS.BAISSE)
  })
  it('10 % → 15 % est une HAUSSE', () => {
    expect(sensDuChangement({ ancienTaux: 10, nouveauTaux: 15 })).toBe(SENS.HAUSSE)
  })
  it('⚠️ même taux : ce n’est pas une promotion financière', () => {
    expect(sensDuChangement({ ancienTaux: 12, nouveauTaux: 12 })).toBe(SENS.IDENTIQUE)
  })
  it('un taux illisible ne produit pas un sens', () => {
    expect(sensDuChangement({ ancienTaux: null, nouveauTaux: 12 })).toBeNull()
  })
})

describe('2. 🔴 LA NOUVELLE RÈGLE NE VAUT PAS POUR LE PASSÉ', () => {
  it('une date d’effet antérieure à aujourd’hui est REFUSÉE', () => {
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
      dateEffet: '2026-10-23', aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS.DATE_PASSEE)
  })

  it('et le motif le DIT — « les bulletins déjà établis gardent leur fondement »', () => {
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
      dateEffet: '2025-01-01', aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.motif).toContain('ne vaut pas pour le passé')
    expect(r.motif).toContain('fondement d’origine')
  })

  it('aujourd’hui même est accepté', () => {
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
      dateEffet: AUJ, aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.ok).toBe(true)
  })

  it('demain aussi', () => {
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
      dateEffet: '2026-11-01', aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.ok).toBe(true)
  })
})

describe('3. On ne promeut que ce qui est une règle d’entreprise', () => {
  it('une convention ne se promeut pas : elle l’est déjà', () => {
    const r = verifierEnvoi({
      natureActuelle: 'convention', ancienTaux: 12, nouveauTaux: 12,
      dateEffet: AUJ, aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.refus).toBe(REFUS.PAS_UNE_REGLE_DENTREPRISE)
  })
})

describe('4. Le fondement retrouvé doit être COMPLET', () => {
  const base = {
    natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
    dateEffet: AUJ, aujourdhui: AUJ,
  }

  it('sans article, refus', () => {
    const r = verifierEnvoi({ ...base, fondement: { ...CONVENTION, article: null } })
    expect(r.refus).toBe(REFUS.FONDEMENT_INCOMPLET)
    expect(r.motif).toContain('article')
  })

  it('sans référence, refus', () => {
    const r = verifierEnvoi({ ...base, fondement: { ...CONVENTION, reference: '' } })
    expect(r.ok).toBe(false)
  })

  it('🔴 une source NON LUE ne fonde rien — même une promotion', () => {
    const r = verifierEnvoi({ ...base, fondement: { ...CONVENTION, preuve: 'NON_LU' } })
    expect(r.refus).toBe(REFUS.FONDEMENT_INCOMPLET)
    expect(r.motif).toContain('n’a pas été lue')
  })

  it('un « fondement » qui n’est pas une convention est refusé', () => {
    const r = verifierEnvoi({ ...base, fondement: { ...CONVENTION, nature: 'LOI' } })
    expect(r.ok).toBe(false)
  })
})

describe('5. L’acte porte le CHIFFRE, pas seulement le fondement', () => {
  it('le motif dit 15 % → 12 % et le sens', () => {
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 15, nouveauTaux: 12,
      dateEffet: '2026-11-01', aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.motif).toContain('15 % → 12 %')
    expect(r.motif).toContain('baisse')
    expect(r.motif).toContain('art. 12')
  })

  it('⚠️ un consentement donné sur une abstraction n’en est pas un', () => {
    //  L'entreprise doit pouvoir lire ce qui change avant de confirmer.
    const r = verifierEnvoi({
      natureActuelle: 'entreprise', ancienTaux: 10, nouveauTaux: 15,
      dateEffet: '2026-11-01', aujourdhui: AUJ, fondement: CONVENTION,
    })
    expect(r.motif).toContain('hausse')
  })
})

describe('6. 🔴 Sans confirmation de l’entreprise, on n’applique pas', () => {
  it('étape « à confirmer » : refus', () => {
    const r = verifierApplication({
      etape: ETAPE.A_CONFIRMER, dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('n’a pas encore confirmé')
  })

  it('confirmée mais sans le drapeau : refus', () => {
    const r = verifierApplication({
      etape: ETAPE.CONFIRMEE, confirmeParLEntreprise: false,
      dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(false)
  })

  it('✅ confirmée par l’entreprise : appliquée', () => {
    const r = verifierApplication({
      etape: ETAPE.CONFIRMEE, confirmeParLEntreprise: true,
      dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(true)
    expect(r.avertissement).toBeNull()
  })
})

describe('7. La voie exceptionnelle du superadmin existe, et se paie d’un motif', () => {
  it('🔴 sans motif (ou trop court), refus', () => {
    const r = verifierApplication({
      etape: ETAPE.A_CONFIRMER, sansConfirmation: true, motifSansConfirmation: 'urgent',
      dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS.MOTIF_ABSENT)
  })

  it('avec un motif, elle passe — et l’entreprise EST avertie', () => {
    const motif = 'Convention de branche opposable depuis le décret, application obligatoire.'
    const r = verifierApplication({
      etape: ETAPE.A_CONFIRMER, sansConfirmation: true, motifSansConfirmation: motif,
      dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(true)
    expect(r.avertissement).toContain('sans votre confirmation')
    expect(r.avertissement).toContain(motif)
  })
})

describe('8. ⚠️ L’entreprise qui refuse n’est pas forcée par la voie normale', () => {
  it('un acte refusé ne s’applique pas : il faut une nouvelle demande', () => {
    const r = verifierApplication({
      etape: ETAPE.REFUSEE, confirmeParLEntreprise: true,
      dateEffet: '2026-11-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('refusé')
  })
})

describe('9. 🔴 La date est revérifiée au moment d’appliquer', () => {
  it('une date devenue passée entre-temps est refusée', () => {
    //  ⚠️ Entre la demande et la confirmation, des jours ont passé. Une date
    //     qui était future peut être devenue passée : on ne l’applique pas
    //     « de travers », on la refuse et on redemande une date.
    const r = verifierApplication({
      etape: ETAPE.CONFIRMEE, confirmeParLEntreprise: true,
      dateEffet: '2026-10-01', aujourdhui: AUJ, sens: SENS.BAISSE,
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS.DATE_PASSEE)
  })
})

describe('10. Un acte déjà appliqué ne s’applique pas deux fois', () => {
  it('refus explicite', () => {
    const r = verifierApplication({
      etape: ETAPE.APPLIQUEE, confirmeParLEntreprise: true,
      dateEffet: '2026-12-01', aujourdhui: AUJ, sens: SENS.HAUSSE,
    })
    expect(r.refus).toBe(REFUS.DEJA_APPLIQUEE)
  })
})
