// src/lib/__tests__/heuresComplementaires.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — LE TEMPS PARTIEL N'EST PAS JUGÉ AU SEUIL DE 40 H
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT QUE CE BANC FERME, ET IL EST RÉEL.
//
//    `tranchesLegales` appliquait le seuil légal de 40 h à tout le monde.
//    Un salarié qui avait signé pour 20 h/semaine et en travaillait 30 voyait
//    30 h « normales ». Ses 10 heures au-delà du contrat n'existaient nulle
//    part : ni payées, ni comptées, ni signalées.
//
//    Ce n'est pas une imprécision d'affichage, c'est un faux bulletin.
//
// ⚠️ CE QUE CES TESTS NE PROUVENT PAS.
//
//    Ils ne prouvent AUCUN montant. Le taux de majoration des heures
//    complémentaires n'est fixé ni par la loi 2017-05, ni par l'arrêté 469,
//    ni par la CCT que nous avons lue : il relève de la convention collective
//    de branche. Ce banc vérifie donc des HEURES, et vérifie que le produit
//    refuse de les valoriser.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  tranchesContractuelles,
  controlerSemaines,
  baremeHebdomadaire,
} from '../decompteHebdomadaire'
import { reglesPays, DOMAINE_HS } from '../conformiteTempsTravail'

//  Le vrai barème béninois, résolu depuis la fiche pays — pas un chiffre
//  écrit ici. Si la fiche change, ce banc suit.
const BAREME_BJ = baremeHebdomadaire(
  reglesPays('BJ', DOMAINE_HS),
)

const semaine = (heures) => [{ dateStr: '2026-03-16', totalWorkedSeconds: heures * 3600 }]

describe('la fiche Bénin porte le barème lu, pas un barème de repli', () => {
  it('40 h, 12 % de la 41e à la 48e, 35 % au-delà — art. 142 et 147', () => {
    expect(BAREME_BJ.seuilHebdo).toBe(40)
    expect(BAREME_BJ.palier1Jusqua).toBe(48)
    expect(BAREME_BJ.tauxPalier1).toBe(12)
    expect(BAREME_BJ.tauxPalier2).toBe(35)
    expect(BAREME_BJ.source).toBe('pays')
  })
})

describe('un temps partiel a DEUX tranches, pas une', () => {
  const contrat = 20 // h/semaine

  it('30 h travaillées = 20 h normales + 10 h complémentaires, 0 h supplémentaire', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 30,
      heuresContractuelles: contrat,
      bareme: BAREME_BJ,
    })
    expect(t.normales).toBe(20)
    expect(t.complementaires).toBe(10)
    expect(t.supplementaires).toBe(0)
    expect(t.estTempsPartiel).toBe(true)
  })

  it('⚠️ 42 h = 20 h normales + 20 h complémentaires + 2 h supplémentaires', () => {
    //    C'est LE cas que l'ancien code ratait complètement. Il aurait dit
    //    « 40 h normales + 2 h sup » : 20 heures de travail rémunérées au
    //    tarif normal alors qu'elles dépassent le contrat.
    const t = tranchesContractuelles({
      heuresTravaillees: 42,
      heuresContractuelles: contrat,
      bareme: BAREME_BJ,
    })
    expect(t.normales).toBe(20)
    expect(t.complementaires).toBe(20)
    expect(t.supplementaires).toBe(2)
  })

  it('le mur légal n’est jamais franchi par la tranche complémentaire', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 50,
      heuresContractuelles: contrat,
      bareme: BAREME_BJ,
    })
    expect(t.complementaires).toBe(20) // 40 - 20, et pas 30
    expect(t.supplementaires).toBe(10)
  })
})

describe('le plafond du dixième — arrêté 469, art. 5', () => {
  it('20 h de contrat → 2 h de plafond ; 3 h faites = 1 h au-delà', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 23,
      heuresContractuelles: 20,
      bareme: BAREME_BJ,
    })
    expect(t.plafondDixieme).toBe(2)
    expect(t.complementaires).toBe(3)
    expect(t.depassementDixieme).toBe(1)
  })

  it('⚠️ le plafond SUIT le contrat : 30 h → 3 h, pas 2 h', () => {
    //    Un plafond saisi en dur serait faux pour la moitié des contrats.
    const t = tranchesContractuelles({
      heuresTravaillees: 33,
      heuresContractuelles: 30,
      bareme: BAREME_BJ,
    })
    expect(t.plafondDixieme).toBe(3)
    expect(t.depassementDixieme).toBe(0)
  })

  it('dans le plafond, aucun dépassement signalé', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 22,
      heuresContractuelles: 20,
      bareme: BAREME_BJ,
    })
    expect(t.depassementDixieme).toBe(0)
  })

  it('le mur est signalé dès que la durée légale est ATTEINTE', () => {
    //  « au niveau de la durée légale » : 40 h pile suffit, il n'en faut
    //  pas 41. C'est le texte, mot pour mot.
    expect(tranchesContractuelles({
      heuresTravaillees: 40, heuresContractuelles: 20, bareme: BAREME_BJ,
    }).murAtteint).toBe(true)
    expect(tranchesContractuelles({
      heuresTravaillees: 39.9, heuresContractuelles: 20, bareme: BAREME_BJ,
    }).murAtteint).toBe(false)
  })
})

describe('⚠️ l’absence de durée contractuelle ne devient JAMAIS un temps partiel', () => {
  it('null → contratManquant, et tout reste au seuil légal', () => {
    //    Traiter `null` comme `0` ferait de la semaine entière des heures
    //    complémentaires, et de tout le monde un temps partiel.
    const t = tranchesContractuelles({
      heuresTravaillees: 45,
      heuresContractuelles: null,
      bareme: BAREME_BJ,
    })
    expect(t.contratManquant).toBe(true)
    expect(t.estTempsPartiel).toBe(false)
    expect(t.complementaires).toBe(0)
    expect(t.supplementaires).toBe(5)
    expect(t.plafondDixieme).toBeNull()
  })

  it('0 et NaN se comportent comme null — ce ne sont pas des contrats', () => {
    for (const valeur of [0, NaN, undefined, '']) {
      const t = tranchesContractuelles({
        heuresTravaillees: 45, heuresContractuelles: valeur, bareme: BAREME_BJ,
      })
      expect(t.contratManquant).toBe(true)
      expect(t.complementaires).toBe(0)
    }
  })

  it('un contrat de 39 h n’est PAS un temps partiel (seuil du 1/5, art. 14)', () => {
    //  Il faut être inférieur d'au moins un cinquième : 32 h ou moins sur une
    //  base de 40 h. 39 h reste un temps plein au sens de la loi.
    const t = tranchesContractuelles({
      heuresTravaillees: 42, heuresContractuelles: 39, bareme: BAREME_BJ,
    })
    expect(t.estTempsPartiel).toBe(false)
    expect(t.complementaires).toBe(0)
    expect(t.supplementaires).toBe(2)
  })
})

describe('⭐ le produit COMPTE mais refuse de VALORISER', () => {
  it('le taux des heures complémentaires n’est pas une donnée nationale', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 25, heuresContractuelles: 20, bareme: BAREME_BJ,
    })
    expect(t.tauxComplementairesFixeParLaLoi).toBe(false)
    expect(t.sourceComplementaires).toContain('arrêté 469')
  })

  it('aucun montant n’est rendu — ni taux, ni majoration, ni salaire', () => {
    const t = tranchesContractuelles({
      heuresTravaillees: 25, heuresContractuelles: 20, bareme: BAREME_BJ,
    })
    const cles = Object.keys(t).join(' ').toLowerCase()
    expect(cles).not.toMatch(/montant|salaire|remuneration|majoration:/)
    expect(t).not.toHaveProperty('taux')
    expect(t).not.toHaveProperty('tauxMajoration')
  })
})

describe('le constat de la semaine porte la découpe contractuelle', () => {
  it('une semaine de 30 h pour un contrat de 20 h remonte 10 h complémentaires', () => {
    const constat = controlerSemaines({
      jours: semaine(30),
      bareme: BAREME_BJ,
      heuresContractuelles: 20,
    })
    expect(constat.total.heuresComplementaires).toBe(10)
    expect(constat.total.heuresSupp).toBe(0)
    expect(constat.contrat.tempsPartiel).toBe(true)
    expect(constat.contrat.connu).toBe(true)
    expect(constat.semaines[0].contractuel.complementaires).toBe(10)
  })

  it('sans durée contractuelle, le constat DIT qu’elle manque', () => {
    const constat = controlerSemaines({ jours: semaine(30), bareme: BAREME_BJ })
    expect(constat.contrat.connu).toBe(false)
    expect(constat.contrat.heuresContractuelles).toBeNull()
    expect(constat.total.heuresComplementaires).toBe(0)
  })

  it('le temps partiel préexistant n’est pas cassé : heures sup inchangées', () => {
    //  ⚠️ La découpe contractuelle s'AJOUTE au constat légal, elle ne le
    //     remplace pas. Un temps partiel qui dépasse 40 h doit toujours voir
    //     ses heures supplémentaires calculées comme avant.
    const constat = controlerSemaines({
      jours: semaine(42),
      bareme: BAREME_BJ,
      heuresContractuelles: 20,
    })
    expect(constat.total.heuresSupp).toBe(2)
    expect(constat.total.palier1).toBe(2)
    expect(constat.total.heuresComplementaires).toBe(20)
  })

  it('le dépassement du dixième est cumulé sur plusieurs semaines', () => {
    const constat = controlerSemaines({
      jours: [
        { dateStr: '2026-03-16', totalWorkedSeconds: 23 * 3600 },
        { dateStr: '2026-03-23', totalWorkedSeconds: 24 * 3600 },
      ],
      bareme: BAREME_BJ,
      heuresContractuelles: 20,
    })
    //  Semaine 1 : 3 h de complémentaires, plafond 2 → 1 h au-delà.
    //  Semaine 2 : 4 h, plafond 2 → 2 h au-delà. Total 3 h.
    expect(constat.total.depassementDixieme).toBe(3)
    expect(constat.total.semainesHorsPlafond).toBe(2)
  })
})
