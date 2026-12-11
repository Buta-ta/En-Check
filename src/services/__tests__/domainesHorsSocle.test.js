// src/services/__tests__/domainesHorsSocle.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 188 — AUCUN DOMAINE NE VIT HORS DU SOCLE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT QUE CE TEST FERME, ET QUI VIENT DU ROUND 187.
//
//    Le round 187 a ajouté le domaine `paiement_salaire` à la fiche BJ — et a
//    oublié de l'inscrire dans `DOMAINES_OBLIGATION`. Rien n'a cassé, et c'est
//    précisément ce qui rend le défaut coûteux :
//
//      · `domainesManquants` ne le comptait pas ;
//      · `comparerPays` ne le comparait pas ;
//      · `couverturePays` annonçait « sur 13 domaines » pour une fiche qui en
//        porte 14.
//
//    Un domaine hors socle ne s'ajoute pas : il DISPARAÎT des contrôles.
//    Le test vaut pour tous les pays, présents et futurs.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { FICHES } from '../../data/pays'
import {
  DOMAINES_OBLIGATION,
  domainesManquants,
  validerFichePays,
  obligationOpposable,
} from '../../lib/socleJuridique'

describe('chaque domaine déclaré par un pays existe au socle', () => {
  for (const [code, fiche] of Object.entries(FICHES)) {
    it(`${code} : aucun domaine orphelin`, () => {
      const declares = (fiche.obligations || []).map((o) => o.domaine).filter(Boolean)
      const orphelins = declares.filter((d) => !DOMAINES_OBLIGATION.includes(d))
      expect(orphelins, `domaines hors socle : ${orphelins.join(', ')}`).toEqual([])
    })
  }
})

describe('le Bénin couvre maintenant tous les domaines du socle', () => {
  it('aucun domaine manquant', () => {
    //  ⚠️ Si ce test tombe, ce n'est pas une régression : c'est un domaine
    //     ajouté au socle que la fiche n'a pas encore traité. Il faut alors
    //     soit le renseigner, soit assumer l'absence — mais le voir.
    expect(domainesManquants(FICHES.BJ)).toEqual([])
  })

  it('le nombre d’obligations égale le nombre de domaines du socle', () => {
    expect(FICHES.BJ.obligations).toHaveLength(DOMAINES_OBLIGATION.length)
  })
})

describe('la fiche Bénin reste valide après l’ajout', () => {
  it('aucun défaut de structure', () => {
    expect(validerFichePays(FICHES.BJ).manques).toEqual([])
  })
})

describe('le Congo reste vide, et c’est correct', () => {
  //  ⚠️ CE QUE LA FICHE CONGOLAISE FAIT, ET QU'ON POURRAIT LUI REPROCHER.
  //     Elle ne laisse AUCUN domaine manquant — et c'est volontaire : chaque
  //     domaine du socle est DÉCLARÉ, à l'état `INCONNU`. Un domaine déclaré
  //     inconnu est une information ; un domaine omis est un défaut de fiche.
  //     (Le test qui affirmait l'inverse était faux : je l'ai écrit avant de
  //     lire la fiche.)
  it('aucun domaine n’est omis : tous sont déclarés INCONNU', () => {
    expect(domainesManquants(FICHES.CG)).toEqual([])
    expect(FICHES.CG.obligations).toHaveLength(DOMAINES_OBLIGATION.length)
    for (const o of FICHES.CG.obligations) {
      expect(o.etat, `${o.domaine} n'est pas INCONNU`).toBe('INCONNU')
    }
  })

  it('aucune obligation congolaise n’est opposable', () => {
    //  ⚠️ C'est la vraie garantie : la fiche est complète en apparence, et
    //     pourtant RIEN n'y fonde un contrôle. Sans ce test, « 14 domaines
    //     déclarés » se lirait comme « 14 règles connues ».
    for (const o of FICHES.CG.obligations) {
      expect(obligationOpposable(o).ok, `${o.domaine} est opposable`).toBe(false)
    }
  })
})
