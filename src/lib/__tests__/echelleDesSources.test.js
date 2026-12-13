import { describe, it, expect } from 'vitest'
import {
  MARCHE, PORTEE_MARCHE, MARCHES_FONDATRICES,
  marcheCourante, naturePourEnregistrement,
} from '../echelleDesSources'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ L'ÉCHELLE DES SOURCES — LE PRINCIPE NE DOIT PAS SE PERDRE EN CHEMIN
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE TEST LE PLUS IMPORTANT DE CE FICHIER EST LE N° 2.
//    Il vérifie que la pratique du marché ne devient JAMAIS une source de
//    droit. C'est la tentation la plus naturelle : on a regardé ce que fait
//    la France, on a retenu 10 %, et on se dit « c'est fondé ». Non. C'est
//    une décision d'entreprise inspirée d'ailleurs, et ça doit s'écrire.
// ═══════════════════════════════════════════════════════════════════════════

describe('1. L’ordre du principe ne se saute pas', () => {
  it('la loi d’abord', () => {
    const r = marcheCourante({ loiLue: true, conventionLue: true, marcheEtudie: true })
    expect(r.marche).toBe(MARCHE.LOI)
    expect(r.fondementDroit).toBe(true)
  })

  it('⚠️ la convention ensuite — même si le marché a été étudié', () => {
    //  ⚠️ Sauter la convention parce qu'on a une inspiration étrangère ferait
    //     préférer une pratique de concurrent à un texte béninois applicable.
    const r = marcheCourante({ loiLue: false, conventionLue: true, marcheEtudie: true })
    expect(r.marche).toBe(MARCHE.CONVENTION)
    expect(r.fondementDroit).toBe(true)
  })

  it('le marché seulement quand les deux manquent', () => {
    const r = marcheCourante({ marcheEtudie: true })
    expect(r.marche).toBe(MARCHE.INSPIRATION)
    expect(r.fondementDroit).toBe(false)
  })

  it('rien de lu : on doit encore chercher', () => {
    const r = marcheCourante({})
    expect(r.doitChercherEncore).toBe(true)
  })
})

describe('2. 🔴 AUCUNE PRATIQUE DE MARCHÉ N’EST UNE SOURCE DE DROIT', () => {
  it('la table le dit pour les trois marches non fondatrices', () => {
    for (const m of [MARCHE.MARCHE, MARCHE.INSPIRATION, MARCHE.ENTREPRISE]) {
      expect(PORTEE_MARCHE[m].fondementDroit).toBe(false)
      expect(PORTEE_MARCHE[m].opposable).toBe(false)
      expect(PORTEE_MARCHE[m].peutCiterUnArticle).toBe(false)
    }
  })

  it('seules la loi et la convention fondent une règle', () => {
    expect(MARCHES_FONDATRICES).toEqual([MARCHE.LOI, MARCHE.CONVENTION])
  })

  it('🔴 « marché » n’a AUCUNE nature de donnée — il ne doit pas entrer en base', () => {
    //  ⚠️ Si `natureDonnee` valait 'marche', un jour quelqu'un l'écrirait dans
    //     une colonne `nature`, et le schéma qui n'accepte que
    //     ('convention','entreprise') refuserait — ou pire, on élargirait la
    //     contrainte pour « faire passer ». Ce test barre la route avant.
    expect(PORTEE_MARCHE[MARCHE.MARCHE].natureDonnee).toBeNull()
  })
})

describe('3. Une inspiration redevient une décision d’entreprise', () => {
  it('⚠️ la valeur inspirée s’enregistre sous nature `entreprise`', () => {
    expect(PORTEE_MARCHE[MARCHE.INSPIRATION].natureDonnee).toBe('entreprise')
  })

  it('avec une trace qui dit d’où elle vient', () => {
    const r = naturePourEnregistrement({
      marche: MARCHE.INSPIRATION,
      origine: 'pratique française des heures complémentaires majorées de 10 %',
    })
    expect(r.acceptable).toBe(true)
    expect(r.natureDonnee).toBe('entreprise')
    expect(r.traceAAccompagner).toContain('Inspiré de')
    expect(r.traceAAccompagner).toContain('non opposable')
  })

  it('🔴 sans origine nommée, elle est refusée', () => {
    //  ⚠️ Une inspiration sans origine n'a aucun avantage sur un chiffre tiré
    //     au hasard — et elle prétend le contraire.
    const r = naturePourEnregistrement({ marche: MARCHE.INSPIRATION })
    expect(r.acceptable).toBe(false)
    expect(r.motifRefus).toContain('nommer son origine')
  })

  it('« ailleurs » n’est pas une origine', () => {
    const r = naturePourEnregistrement({ marche: MARCHE.INSPIRATION, origine: '   ' })
    expect(r.acceptable).toBe(false)
  })
})

describe('4. ⚠️ La pratique du marché ne s’enregistre pas elle-même', () => {
  it('enregistrer « marché » est refusé, avec la marche à suivre', () => {
    const r = naturePourEnregistrement({ marche: MARCHE.MARCHE })
    expect(r.acceptable).toBe(false)
    expect(r.motifRefus).toContain('décision d’entreprise')
  })
})

describe('5. L’entreprise garde toujours la main', () => {
  it('une décision d’entreprise s’enregistre, sans origine à fournir', () => {
    const r = naturePourEnregistrement({ marche: MARCHE.ENTREPRISE })
    expect(r.acceptable).toBe(true)
    expect(r.natureDonnee).toBe('entreprise')
    expect(r.traceAAccompagner).toBeNull()
  })

  it('⚠️ mais elle n’est jamais opposable', () => {
    expect(PORTEE_MARCHE[MARCHE.ENTREPRISE].opposable).toBe(false)
  })
})

describe('6. La loi et la convention, elles, restent opposables', () => {
  it('la loi se cite par article', () => {
    expect(PORTEE_MARCHE[MARCHE.LOI].peutCiterUnArticle).toBe(true)
    expect(naturePourEnregistrement({ marche: MARCHE.LOI }).natureDonnee).toBe('legal')
  })

  it('la convention aussi', () => {
    expect(PORTEE_MARCHE[MARCHE.CONVENTION].peutCiterUnArticle).toBe(true)
    expect(naturePourEnregistrement({ marche: MARCHE.CONVENTION }).natureDonnee).toBe('convention')
  })
})

describe('7. Une marche inconnue échoue proprement', () => {
  it('aucune nature, un motif clair', () => {
    const r = naturePourEnregistrement({ marche: 'BIDON' })
    expect(r.acceptable).toBe(false)
    expect(r.natureDonnee).toBeNull()
    expect(r.motifRefus).toContain('Marche inconnue')
  })
})
