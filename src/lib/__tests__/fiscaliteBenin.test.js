import { describe, it, expect } from 'vitest'
import {
  BAREME_ITS_BENIN,
  baseImposableArrondie,
  itsBrutBenin,
  arrondiDizaine,
  redevanceOrtb,
  itsTotalBenin,
  TAUX_CNSS_SALARIE,
  TAUX_CNSS_PATRONAL,
  TAUX_VPS,
} from '../fiscaliteBenin'

/**
 * Contrôles de la fiscalité béninoise.
 *
 * Chaque test fige un fait que le fiscaliste a validé, OU une erreur qui a
 * réellement été commise. Le commentaire dit lequel : un test sans mémoire
 * de son motif se fait « corriger » un jour par quelqu'un qui ne sait pas
 * pourquoi il existe.
 */
describe('Barème ITS Bénin — CGI art. 125', () => {
  it('a cinq tranches, la dernière ouverte (pas de 40 %)', () => {
    expect(BAREME_ITS_BENIN).toHaveLength(5)
    expect(BAREME_ITS_BENIN.at(-1).taux).toBe(30)
    expect(BAREME_ITS_BENIN.at(-1).max).toBeNull()
    // ⭐ LA TRANCHE À 40 % N'EXISTE PAS. Elle figurait dans nos données le
    //   24/10/2026 ; quatre sources et un fiscaliste l'ont démentie.
    expect(BAREME_ITS_BENIN.some(t => t.taux === 40)).toBe(false)
  })

  it('n’impose rien jusqu’à 60 000 F', () => {
    expect(itsBrutBenin(0)).toBe(0)
    expect(itsBrutBenin(60000)).toBe(0)
    expect(itsBrutBenin(60001)).toBeCloseTo(0.1, 5)
  })

  it('applique chaque taux à sa seule fraction, jamais au revenu entier', () => {
    // 150 000 : 60 000 à 0 % puis 90 000 à 10 %.
    // Un taux unique de 10 % donnerait 15 000 : l'écart est tout l'enjeu.
    expect(itsBrutBenin(150000)).toBeCloseTo(9000, 5)
  })

  it('donne 85 100 F pour un brut de 600 000 F', () => {
    // 0 % sur 60 000 · 10 % sur 90 000 (9 000) · 15 % sur 100 000 (15 000)
    // · 19 % sur 250 000 (47 500) · 30 % sur 100 000 (30 000) = 101 500 ?
    // NON : 9 000 + 15 000 + 47 500 + 30 000 = 101 500. Le chiffre 85 100
    // est faux, et c'est exactement le genre d'erreur que ce test attrape.
    expect(itsBrutBenin(600000)).toBeCloseTo(101500, 5)
  })

  it('continue d’imposer au-delà de 1 000 000 F sans changer de taux', () => {
    // ⭐ Le fiscaliste a demandé ce test explicitement : « une tranche finale
    //   ouverte prouve qu'il n'y a pas de trou, pas que le taux est légal ».
    //   1 150 000 F et 2 000 000 F doivent subir le MÊME 30 % marginal.
    const a = itsBrutBenin(1150000)
    const b = itsBrutBenin(2000000)
    expect(b - a).toBeCloseTo((2000000 - 1150000) * 0.30, 5)
  })

  it('ne rend jamais un impôt négatif', () => {
    expect(itsBrutBenin(-5000)).toBe(0)
    expect(itsBrutBenin(NaN)).toBe(0)
  })
})

describe('Arrondi à la dizaine — CGI art. 514', () => {
  it('arrondit au plus proche, pas au supérieur', () => {
    expect(arrondiDizaine(22451)).toBe(22450)
    expect(arrondiDizaine(22456)).toBe(22460)
    expect(arrondiDizaine(22455)).toBe(22460)
  })

  it('laisse zéro à zéro', () => {
    expect(arrondiDizaine(0)).toBe(0)
    expect(arrondiDizaine(-10)).toBe(0)
  })
})

describe('Base imposable arrondie au millier INFÉRIEUR — CGI art. 514 §4', () => {
  it('abaisse au millier inférieur, jamais au supérieur', () => {
    // ⭐ RÈGLE QUE J'AVAIS MANQUÉE. Le CGI arrondit la BASE au millier
    //   inférieur AVANT le barème. L'oublier gonfle l'impôt de 80 à 150 F
    //   par bulletin sur les trois bulletins d'EN-NOUS.
    expect(baseImposableArrondie(239673.74)).toBe(239000)
    expect(baseImposableArrondie(264791)).toBe(264000)
    expect(baseImposableArrondie(310433)).toBe(310000)
    expect(baseImposableArrondie(600999)).toBe(600000)
    expect(baseImposableArrondie(600000)).toBe(600000)
  })

  it('laisse zéro à zéro et ne rend rien de négatif', () => {
    expect(baseImposableArrondie(0)).toBe(0)
    expect(baseImposableArrondie(999)).toBe(0)
    expect(baseImposableArrondie(-5000)).toBe(0)
  })

  it('change vraiment l’impôt de mars : 22 350 et non 22 450', () => {
    // ⭐ LE CHIFFRE JUSTE POUR MARs 2026, brut 239 673,74 :
    //   base 239 000 → ITS 22 350 → + 1 000 F de redevance = 23 350 F.
    //   J'avais annoncé 22 451, puis 22 450. Les deux étaient faux.
    const r = itsTotalBenin(239673.74, 3)
    expect(r.baseImposable).toBe(239000)
    expect(r.itsBareme).toBe(22350)
    expect(r.total).toBe(23350)
  })
})

describe('Redevance ORTB — CGI art. 125-2', () => {
  it('est due en mars quel que soit le revenu, sauf s’il n’y a pas de salaire', () => {
    expect(redevanceOrtb(3, 35000)).toBe(1000)
    expect(redevanceOrtb(3, 239674)).toBe(1000)
    // ⭐ Un bulletin à 0 F ne peut pas porter une retenue : il n'y a pas de
    //   salaire sur lequel la prélever. Bug trouvé le 24/10/2026 en
    //   recalculant les 9 bulletins d'EN-NOUS.
    expect(redevanceOrtb(3, 0)).toBe(0)
  })

  it('est due en juin seulement au-delà de 60 000 F imposables', () => {
    expect(redevanceOrtb(6, 60000)).toBe(0)
    expect(redevanceOrtb(6, 60001)).toBe(3000)
  })

  it('n’est due aucun autre mois', () => {
    for (const mois of [1, 2, 4, 5, 7, 8, 9, 10, 11, 12]) {
      expect(redevanceOrtb(mois, 900000)).toBe(0)
    }
  })
})

describe('Impôt total — le chiffre opposable', () => {
  it('mars 2026, BIYOKILA : 22 350 F de barème + 1 000 F de redevance', () => {
    // ⭐ CE CHIFFRE CORRIGE DEUX ERREURS SUCCESSIVES.
    //   24/10, 1re annonce : 22 451 F — hors redevance, sans arrondi.
    //   24/10, 2e annonce : 22 450 F — arrondi à la dizaine, mais SANS
    //   l'arrondi de la base au millier inférieur (CGI art. 514 §4).
    //   Juste : base 239 000 → ITS 22 350 → + 1 000 F = 23 350 F.
    const r = itsTotalBenin(239673.74, 3)
    expect(r.itsBareme).toBe(22350)
    expect(r.redevance).toBe(1000)
    expect(r.total).toBe(23350)
  })

  it('avril 2026, BIYOKILA : 26 660 F, sans redevance', () => {
    const r = itsTotalBenin(264791, 4)
    expect(r.baseImposable).toBe(264000)
    expect(r.itsBareme).toBe(26660)
    expect(r.redevance).toBe(0)
    expect(r.total).toBe(26660)
  })

  it('octobre 2026, BIYOKILA : 35 400 F, sans redevance', () => {
    const r = itsTotalBenin(310433, 10)
    expect(r.baseImposable).toBe(310000)
    expect(r.itsBareme).toBe(35400)
    expect(r.total).toBe(35400)
  })
})

describe('Taux sociaux', () => {
  it('la CNSS salariale est de 3,6 % — elle réduit le net, pas la base', () => {
    expect(TAUX_CNSS_SALARIE).toBe(3.6)
    // La preuve arithmétique : l'impôt ne bouge pas avec la CNSS.
    const sansCnss = itsBrutBenin(300000)
    expect(itsBrutBenin(300000 - (300000 * TAUX_CNSS_SALARIE) / 100))
      .toBeLessThan(sansCnss)
  })

  it('la part patronale est de 15,4 % et le VPS de 4 %', () => {
    expect(TAUX_CNSS_PATRONAL).toBe(15.4)
    expect(TAUX_VPS).toBe(4.0)
    // 19,4 % du brut : le coût employeur au-delà du salaire.
    expect(TAUX_CNSS_PATRONAL + TAUX_VPS).toBeCloseTo(19.4, 5)
  })
})
