// src/services/__tests__/paysCodes.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🇧🇯 LE BÉNIN S'ÉCRIT `BJ` — ET LE CODE NE SE TROMPE PLUS DE PAYS
//
// DÉCISION DU FONDATEUR (24/10/2026) : « le Bénin doit être en BJ et pas en
// BEN ».
//
// CE QUI ÉTAIT CASSÉ, MESURÉ EN BASE AVANT CORRECTION
// ────────────────────────────────────────────────────────────────────────────
//   public_holidays.country_code .......... BJ   (11 lignes)
//   enterprises.country_code .............. BEN  (1 ligne)
//   countries_payroll_config.country_code . BEN  (1 ligne)
//
//   `modelesFeries('BEN')` → null ;  `modeleFeries('BJ')` → le modèle Bénin.
//
//   Sur la page « Jours fériés », la liste des pays est construite par
//   `globalHolidays.map(h => h.country_code)` ∪ `paysAvecModele().map(m => m.code)`.
//   `BEN` et `BJ` y apparaissaient donc comme DEUX pays, dont un seul savait
//   proposer les fêtes.
//
// CE QUE CES TESTS VERROUILLENT
// ────────────────────────────────────────────────────────────────────────────
//   1. `BEN` et `BJ` désignent le même pays, et `BJ` est la forme canonique ;
//   2. le modèle de jours fériés répond pour les deux écritures ;
//   3. un code inconnu n'est PAS remplacé par un pays au hasard ;
//   4. le catalogue de pays ne contient plus AUCUN code à trois lettres.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'

import {
  ALPHA3_VERS_ALPHA2,
  NOMS_PAYS,
  memePays,
  nomPays,
  drapeau,
  infoPays,
  normaliserPays,
  paysConnu,
} from '../paysCodes'
import { modeleFeries } from '../modelesFeries'

describe('le Bénin s’écrit BJ', () => {
  it('ramène BEN vers BJ', () => {
    expect(normaliserPays('BEN')).toBe('BJ')
  })

  it('accepte les minuscules et les espaces', () => {
    expect(normaliserPays(' bj ')).toBe('BJ')
    expect(normaliserPays('Ben')).toBe('BJ')
  })

  it('ne touche pas à un code déjà correct', () => {
    expect(normaliserPays('BJ')).toBe('BJ')
    expect(normaliserPays('SN')).toBe('SN')
  })

  it('reconnaît que BEN et BJ sont le même pays', () => {
    expect(memePays('BEN', 'BJ')).toBe(true)
    expect(memePays('BEN', 'SN')).toBe(false)
  })

  it('nomme le pays dans les deux écritures', () => {
    expect(nomPays('BJ')).toBe('Bénin')
    expect(nomPays('BEN')).toBe('Bénin')
  })
})

describe('le modèle de jours fériés répond enfin pour le Bénin', () => {
  //  C'est LE test qui prouve la correction : avant, la seconde ligne valait
  //  `null` et la page affichait deux « Bénin ».
  it('le modèle se charge avec BJ', () => {
    expect(modeleFeries('BJ')).not.toBeNull()
  })

  it('le modèle se charge aussi avec l’ancienne écriture BEN', () => {
    expect(modeleFeries(normaliserPays('BEN'))).not.toBeNull()
  })

  it('le modèle est bien celui du Bénin', () => {
    const modele = modeleFeries('BJ')
    expect(modele.code).toBe('BJ')
    expect(modele.nom).toBe('Bénin')
  })
})

describe('un code inconnu n’est jamais remplacé par un pays au hasard', () => {
  it('rend le code tel quel', () => {
    expect(normaliserPays('ZZ')).toBe('ZZ')
  })

  it('signale qu’il ne le connaît pas', () => {
    expect(paysConnu('ZZ')).toBe(false)
    expect(paysConnu('BJ')).toBe(true)
    expect(paysConnu('BEN')).toBe(true)
  })

  it('rend une chaîne vide plutôt qu’un faux pays', () => {
    expect(nomPays(null)).toBe('')
    expect(nomPays('')).toBe('')
  })

  it('ne confond pas deux pays voisins', () => {
    //  GN = Guinée, GQ = Guinée équatoriale, GW = Guinée-Bissau.
    //  Une erreur ici paierait un salarié au taux d'un autre pays.
    expect(normaliserPays('GIN')).toBe('GN')
    expect(normaliserPays('GNQ')).toBe('GQ')
    expect(normaliserPays('GNB')).toBe('GW')
    expect(new Set(['GN', 'GQ', 'GW']).size).toBe(3)
  })
})

describe('le catalogue ne contient plus aucun code à trois lettres', () => {
  it('les clés de NOMS_PAYS font au plus deux lettres (sauf OTHER)', () => {
    const trop = Object.keys(NOMS_PAYS).filter(
      (c) => c !== 'OTHER' && c.length !== 2,
    )
    expect(trop).toEqual([])
  })

  it('toutes les valeurs de la table de traduction font deux lettres', () => {
    const trop = Object.values(ALPHA3_VERS_ALPHA2).filter((c) => c.length !== 2)
    expect(trop).toEqual([])
  })

  it('le Bénin n’apparaît plus en trois lettres dans le catalogue', () => {
    expect(Object.keys(NOMS_PAYS)).not.toContain('BEN')
    expect(Object.keys(NOMS_PAYS)).toContain('BJ')
  })
})

// ───────────────────────────────────────────────────────────────────────────
//  AJOUTS DU 24/10/2026 — après la migration des 22 pays en deux lettres
// ───────────────────────────────────────────────────────────────────────────
describe('aucun drapeau n’est inventé pour un pays inconnu', () => {
  it('un code bidon ne produit pas un faux drapeau', () => {
    //  ⚠️ La convention Unicode accepte n'importe quelle paire de lettres :
    //  `ZZ` dessinerait un drapeau parfaitement crédible qui n'existe pas.
    //  Ce test est né d'un vrai bug : le premier jet de `drapeau()` rendait
    //  un emoji pour `ZZ`, et un test existant de la page fériés l'a attrapé.
    expect(drapeau('ZZ')).toBe('')
  })

  it('un pays connu produit le bon drapeau', () => {
    expect(drapeau('BJ')).toBe('🇧🇯')
    expect(drapeau('SN')).toBe('🇸🇳')
    expect(drapeau('CG')).toBe('🇨🇬')
  })

  it('l’ancienne écriture produit le même drapeau', () => {
    expect(drapeau('BEN')).toBe(drapeau('BJ'))
  })
})

describe('le Congo a enfin un nom et un drapeau', () => {
  //  La Pharmacie Blanche Gomes est au Congo-Brazzaville (`COG` puis `CG`).
  //  `SUPPORTED_COUNTRIES` ne contenait que 14 pays et ignorait `CG` :
  //  la page affichait « CG », sans nom ni drapeau.
  it('CG est nommé', () => {
    expect(nomPays('CG')).toBe('Congo-Brazzaville')
  })

  it('infoPays rend les trois informations d’un coup', () => {
    expect(infoPays('CG')).toEqual({
      code: 'CG',
      nom: 'Congo-Brazzaville',
      drapeau: '🇨🇬',
    })
  })

  it('infoPays normalise l’ancienne écriture', () => {
    expect(infoPays('COG').code).toBe('CG')
    expect(infoPays('COG').nom).toBe('Congo-Brazzaville')
  })
})

describe('les 22 pays de la page paie sont tous nommés', () => {
  const PAYS_PAIE = [
    'BJ', 'BF', 'CM', 'CV', 'CF', 'CG', 'CI', 'FR', 'GA', 'GH', 'GN',
    'GM', 'GW', 'GQ', 'ML', 'NE', 'NG', 'CD', 'SN', 'SL', 'TD', 'TG',
  ]

  it('chacun a un nom', () => {
    for (const code of PAYS_PAIE) {
      expect(nomPays(code)).not.toBe('')
      expect(nomPays(code)).not.toBe(code)
    }
  })

  it('chacun a un drapeau', () => {
    for (const code of PAYS_PAIE) {
      expect(drapeau(code)).not.toBe('')
    }
  })

  it('aucun n’a été oublié : 22 codes distincts', () => {
    expect(new Set(PAYS_PAIE).size).toBe(22)
  })
})
