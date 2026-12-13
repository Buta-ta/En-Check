import { describe, it, expect } from 'vitest'
import { insightPrescriptif, insightDeRepli } from '../insightPrescriptif'

// ═══════════════════════════════════════════════════════════════════════════
// 🧭 ROUND 194 — L'INSIGHT DIT CE QU'IL Y A À FAIRE (R7)
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE FICHIER DÉFEND SURTOUT UNE CHOSE : LE ZÉRO MENSONGER.
//    « 0 salarié sans badge » quand on n'a pas pu lire les pointages est plus
//    dangereux qu'une absence de ligne : il rassure à tort. Chaque test de
//    non-renseignement est là pour ça.
// ═══════════════════════════════════════════════════════════════════════════

describe('1. Les trois lignes de l’audit, quand tout est su', () => {
  const r = insightPrescriptif({
    salariesSansBadge: 3,
    bornesMuettes: 1,
    joursAvantEcheance: 6,
    heuresAValider: 0,
  })

  it('trois salariés sans badge', () => {
    expect(r.lignes[0].texte).toBe('3 salariés sans badge aujourd’hui')
    expect(r.lignes[0].route).toBe('/presence')
  })

  it('une borne hors service', () => {
    expect(r.lignes[1].texte).toBe('1 borne hors service')
    expect(r.lignes[1].route).toBe('/pointage-bornes')
  })

  it('échéance de paie dans 6 jours', () => {
    expect(r.lignes[2].texte).toBe('Échéance de paie dans 6 jours')
  })

  it('les heures à valider à zéro ne font pas une ligne', () => {
    //  ⚠️ Une ligne « 0 h à valider » est du bruit : elle n'apprend rien et
    //     prend la place d'une vraie.
    expect(r.lignes.map((l) => l.code)).not.toContain('heures_a_valider')
  })
})

describe('2. 🔴 L’ordre est celui de l’irréversibilité', () => {
  it('le salarié sans badge passe avant l’échéance', () => {
    const r = insightPrescriptif({ salariesSansBadge: 2, joursAvantEcheance: 4 })
    expect(r.lignes[0].code).toBe('sans_badge')
    expect(r.lignes[1].code).toBe('echeance_paie')
  })

  it('⚠️ et l’ordre peut être imposé, pour vérifier qu’il compte', () => {
    const r = insightPrescriptif(
      { salariesSansBadge: 2, joursAvantEcheance: 4 },
      { priorites: ['echeance_paie', 'sans_badge'] },
    )
    expect(r.lignes[0].code).toBe('echeance_paie')
  })
})

describe('3. 🔴 Le zéro mensonger est interdit', () => {
  it('une donnée ABSENTE ne produit pas « 0 salarié sans badge »', () => {
    //  ⚠️ C'est la faute la plus coûteuse possible ici. Un zéro se lit comme
    //     une bonne nouvelle, et il serait faux.
    const r = insightPrescriptif({ salariesSansBadge: null, bornesMuettes: null })
    expect(r.lignes).toHaveLength(0)
    expect(r.lignes.map((l) => l.texte).join(' ')).not.toContain('0 salarié')
  })

  it('et l’absence est DITE dans les manquantes', () => {
    const r = insightPrescriptif({ salariesSansBadge: null })
    expect(r.manquantes).toContain('salaries_sans_badge')
    expect(r.complet).toBe(false)
  })

  it('un vrai zéro ne fait pas de ligne, mais n’est pas « manquant »', () => {
    const r = insightPrescriptif({
      salariesSansBadge: 0, bornesMuettes: 0, joursAvantEcheance: 30, heuresAValider: 0,
    })
    expect(r.lignes).toHaveLength(0)
    expect(r.manquantes).toHaveLength(0)
    expect(r.complet).toBe(true)
  })

  it('🔴 `undefined` et `0` ne sont pas la même chose', () => {
    //  ⚠️ `Number('') === 0` et `Number(undefined) === NaN` : la distinction
    //     tient à un fil. Ce test l'attache.
    //  ⚠️ `complet` porte sur les QUATRE données : on les fournit toutes pour
    //     isoler la seule différence — `undefined` contre `0`.
    const toutes = { bornesMuettes: 0, joursAvantEcheance: 30, heuresAValider: 0 }
    const inconnu = insightPrescriptif({ ...toutes, salariesSansBadge: undefined })
    const zero = insightPrescriptif({ ...toutes, salariesSansBadge: 0 })
    expect(inconnu.complet).toBe(false)
    expect(inconnu.manquantes).toContain('salaries_sans_badge')
    expect(zero.complet).toBe(true)
  })
})

describe('4. L’échéance lointaine n’est pas un insight', () => {
  it('⚠️ « dans 27 jours » est du bruit, pas une prescription', () => {
    const r = insightPrescriptif({ joursAvantEcheance: 27 })
    expect(r.lignes).toHaveLength(0)
  })

  it('à J-3, elle devient critique', () => {
    const r = insightPrescriptif({ joursAvantEcheance: 3 })
    expect(r.lignes[0].gravite).toBe('critique')
  })

  it('le jour même, le texte ne dit pas « dans 0 jour »', () => {
    const r = insightPrescriptif({ joursAvantEcheance: 0 })
    expect(r.lignes[0].texte).toBe('Échéance de paie aujourd’hui')
  })

  it('une échéance passée ne s’affiche pas comme à venir', () => {
    expect(insightPrescriptif({ joursAvantEcheance: -2 }).lignes).toHaveLength(0)
  })
})

describe('5. Le pluriel n’est pas cosmétique', () => {
  it('1 salarié, 2 salariés', () => {
    expect(insightPrescriptif({ salariesSansBadge: 1 }).lignes[0].texte)
      .toBe('1 salarié sans badge aujourd’hui')
    expect(insightPrescriptif({ salariesSansBadge: 2 }).lignes[0].texte)
      .toBe('2 salariés sans badge aujourd’hui')
  })

  it('1 borne, 3 bornes', () => {
    expect(insightPrescriptif({ bornesMuettes: 1 }).lignes[0].texte).toBe('1 borne hors service')
    expect(insightPrescriptif({ bornesMuettes: 3 }).lignes[0].texte).toBe('3 bornes hors service')
  })
})

describe('6. Le repli descriptif reste disponible', () => {
  it('quand rien de prescriptif n’est su, l’ancien insight peut rester', () => {
    //  ⚠️ Le supprimer laisserait un vide sur le tableau de bord — et un vide
    //     se lit comme une panne.
    const r = insightDeRepli('Le pic d’arrivées se situe vers 8 h.')
    expect(r.texte).toContain('pic')
    expect(r.prescriptif).toBe(false)
  })

  it('sans texte de repli, rien plutôt qu’une phrase creuse', () => {
    expect(insightDeRepli(null)).toBeNull()
    expect(insightDeRepli('')).toBeNull()
  })
})
