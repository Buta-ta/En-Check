// src/lib/__tests__/valeurQuiSApplique.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BRANCHEMENT DU SOCLE, CAS PAR CAS
// ═══════════════════════════════════════════════════════════════════════════
// Ce module décide QUEL chiffre s'applique. Chaque test fixe une situation
// réelle, y compris celles où il ne faut SURTOUT pas choisir en silence :
// source non lue, lecture en panne, valeurs divergentes.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { valeurQuiSApplique, ORIGINES, ETATS } from '../valeurQuiSApplique'

const SOURCE_LUE = {
  cle: 'code_travail_bj', reference: 'Loi n° 98-004 du 27 janvier 1998 — articles 142, 147',
  preuve: 'LU',
}

const code = (valeur, extra = {}) => ({ valeur, unite: '%', article: 'art. 147', ...extra })
const socle = (valeur, extra = {}) => ({ valeur, unite: '%', articleCite: 'art. 147', ...extra })

describe('1. La base et la fiche concordent', () => {
  it('même valeur + source lue → accord, et la valeur est celle du code', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5), duSocle: socle(41.5), sourceSocle: SOURCE_LUE,
    })
    expect(r.etat).toBe(ETATS.ACCORD)
    expect(r.valeur).toBe(41.5)
    expect(r.desaccord).toBe(false)
    expect(r.origine).toBe(ORIGINES.SOCLE)
  })

  it('0.15 et 15/100 concordent : la comparaison ignore l’échelle décimale', () => {
    const r = valeurQuiSApplique({
      duCode: code(0.15), duSocle: socle(0.15), sourceSocle: SOURCE_LUE,
    })
    expect(r.etat).toBe(ETATS.ACCORD)
  })
})

describe('2. ⚠️ Une base muette n’est pas une confirmation', () => {
  it('socle absent → CODE_SEUL, jamais ACCORD', () => {
    const r = valeurQuiSApplique({ duCode: code(41.5), duSocle: null })
    expect(r.etat).toBe(ETATS.CODE_SEUL)
    expect(r.valeur).toBe(41.5)
    expect(r.phrase).toContain('absence')
  })

  it('socle présent mais valeur nulle → CODE_SEUL aussi', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5), duSocle: socle(null), sourceSocle: SOURCE_LUE,
    })
    expect(r.etat).toBe(ETATS.CODE_SEUL)
  })
})

describe('3. 🔴 Une valeur du socle non fondée ne s’applique PAS', () => {
  it('source absente → la fiche pays reste la référence', () => {
    const r = valeurQuiSApplique({ duCode: code(41.5), duSocle: socle(12) })
    expect(r.etat).toBe(ETATS.DESACCORD)
    expect(r.valeur).toBe(41.5)
    expect(r.origine).toBe(ORIGINES.CODE_SOCLE_NON_FONDE)
    expect(r.desaccord).toBe(true)
  })

  it('source NON_LU → refusée, même si elle diffère de la fiche', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5),
      duSocle: socle(12),
      sourceSocle: { ...SOURCE_LUE, preuve: 'NON_LU' },
    })
    expect(r.valeur).toBe(41.5)
    expect(r.etat).toBe(ETATS.DESACCORD)
    //  ⚠️ L'apostrophe est DROITE dans `socleJuridique.js` (« n'a pas été lu »).
    //     Chercher la typographique faisait échouer un test sur une valeur
    //     juste — le genre de faux rouge qui apprend à ignorer les rouges.
    expect(r.motif).toMatch(/n.a pas été lu/)
  })

  it('source RESUME_SEULEMENT → refusée elle aussi', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5),
      duSocle: socle(12),
      sourceSocle: { ...SOURCE_LUE, preuve: 'RESUME_SEULEMENT' },
    })
    expect(r.valeur).toBe(41.5)
    expect(r.etat).toBe(ETATS.DESACCORD)
  })

  it('source abrogée → refusée, même si elle est LU', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5),
      duSocle: socle(12),
      sourceSocle: { ...SOURCE_LUE, abroge_par: { reference: 'arrêté plus récent' } },
    })
    expect(r.valeur).toBe(41.5)
    expect(r.etat).toBe(ETATS.DESACCORD)
    expect(r.motif).toContain('ABROGÉ')
  })

  it('⚠️ non fondée et IDENTIQUE à la fiche → pas de désaccord, mais pas d’accord non plus', () => {
    const r = valeurQuiSApplique({ duCode: code(41.5), duSocle: socle(41.5) })
    expect(r.desaccord).toBe(false)
    //  L'état reste DESACCORD : on ne peut pas dire « les deux sources
    //  concordent » quand l'une ne peut pas fonder ce qu'elle dit.
    expect(r.etat).toBe(ETATS.DESACCORD)
    expect(r.valeur).toBe(41.5)
  })
})

describe('4. ⚠️ Une lecture en panne n’est pas un accord', () => {
  it('lectureSocle: erreur → NON_LU, même avec une valeur de code', () => {
    const r = valeurQuiSApplique({ duCode: code(41.5), lectureSocle: 'erreur' })
    expect(r.etat).toBe(ETATS.NON_LU)
    expect(r.valeur).toBe(41.5)
    expect(r.motif).toContain('n’est pas un accord')
  })

  it('panne + fiche muette → AUCUNE, pas NON_LU', () => {
    const r = valeurQuiSApplique({ duCode: null, lectureSocle: 'erreur' })
    expect(r.etat).toBe(ETATS.AUCUNE)
    expect(r.valeur).toBeNull()
  })

  it('la panne passe AVANT un accord apparent', () => {
    //  Même si les deux objets portent la même valeur, on ne peut pas affirmer
    //  qu'ils concordent : on n'a pas lu la base pour de vrai.
    const r = valeurQuiSApplique({
      duCode: code(41.5), duSocle: socle(41.5), sourceSocle: SOURCE_LUE,
      lectureSocle: 'erreur',
    })
    expect(r.etat).toBe(ETATS.NON_LU)
    expect(r.desaccord).toBe(false)
  })
})

describe('5. La loi change : le socle prime, et le dit', () => {
  it('valeur divergente + source lue → SOCLE_PRIME, desaccord signalé', () => {
    const r = valeurQuiSApplique({
      duCode: code(41.5), duSocle: socle(45), sourceSocle: SOURCE_LUE,
    })
    expect(r.etat).toBe(ETATS.SOCLE_PRIME)
    expect(r.valeur).toBe(45)
    expect(r.desaccord).toBe(true)
    expect(r.phrase).toContain('vérifiez que c’est voulu')
  })

  it('la fiche muette + socle fondé → SOCLE_PRIME sans désaccord', () => {
    const r = valeurQuiSApplique({
      duCode: null, duSocle: socle(45), sourceSocle: SOURCE_LUE,
    })
    expect(r.etat).toBe(ETATS.SOCLE_PRIME)
    expect(r.valeur).toBe(45)
    expect(r.desaccord).toBe(false)
  })
})

describe('6. Ni l’une ni l’autre', () => {
  it('AUCUNE, et la valeur est null — pas zéro', () => {
    const r = valeurQuiSApplique({ duCode: null, duSocle: null })
    expect(r.etat).toBe(ETATS.AUCUNE)
    expect(r.valeur).toBeNull()
  })

  it('⚠️ une valeur vide (« ») n’est pas zéro', () => {
    const r = valeurQuiSApplique({ duCode: { valeur: '', unite: '%' }, duSocle: null })
    expect(r.valeur).toBeNull()
    expect(r.etat).toBe(ETATS.AUCUNE)
  })

  it('⚠️ une valeur « 0 » explicite EST zéro — et c’est une vraie valeur', () => {
    const r = valeurQuiSApplique({ duCode: { valeur: 0, unite: '%' }, duSocle: null })
    expect(r.valeur).toBe(0)
    expect(r.etat).toBe(ETATS.CODE_SEUL)
  })
})

describe('7. L’article suit la valeur qui gagne', () => {
  it('quand le socle prime, son article est celui qui est cité', () => {
    const r = valeurQuiSApplique({
      duCode: { valeur: 41.5, unite: '%', article: 'art. 147' },
      duSocle: { valeur: 45, unite: '%', articleCite: 'art. 148' },
      sourceSocle: SOURCE_LUE,
    })
    expect(r.article).toBe('art. 148')
  })

  it('quand le code gagne, son article est celui qui est cité', () => {
    const r = valeurQuiSApplique({
      duCode: { valeur: 41.5, unite: '%', article: 'art. 147' },
      duSocle: { valeur: 12, unite: '%', articleCite: 'art. 148' },
    })
    expect(r.article).toBe('art. 147')
  })
})
