// src/lib/__tests__/ecartJourSemaine.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE MÊME TRAVAIL, DEUX LECTURES — et l'écart n'est pas une erreur
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE CONSTAT (écran « Heures supplémentaires », décembre 2026, En-Nous) :
//
//    Emma BAYLE, semaine du 7 au 13 décembre :
//      mercredi 9   →  1 h 25
//      jeudi 10     → 12 h 27
//      total         13 h 53
//
//    L'écran, qui calcule AU JOUR avec un seuil de 8 h, annonçait 13 h 53
//    d'heures supplémentaires. Le bulletin, qui compte À LA SEMAINE selon
//    l'article 147, en paie ZÉRO (13 h 53 < 40 h).
//
//    Les deux chiffres sont justes dans leur propre logique. Ce qui était
//    faux, c'est de n'en montrer qu'un sans dire lequel avait autorité.
//
// ⚠️ CE QUE CE FICHIER VERROUILLE :
//    - le décompte hebdomadaire ne déclenche rien sous 40 h, même avec des
//      journées longues ;
//    - il déclenche dès la 41e heure, puis au-delà de la 48e ;
//    - les journées COURTES et les journées LONGUES de la même semaine se
//      compensent, ce que le décompte au jour ne sait pas faire.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { controlerSemaines, baremeHebdomadaire } from '../decompteHebdomadaire'
import { reglesPays, DOMAINE_HS } from '../conformiteTempsTravail'

const BAREME_BJ = baremeHebdomadaire(reglesPays('BJ', DOMAINE_HS))

const heures = (h) => Math.round(h * 3600)

describe('le barème béninois lu depuis la fiche pays', () => {
  it('applique 40 h, puis 12 % et 35 % — pas les 25/50 % du produit', () => {
    expect(BAREME_BJ.seuilHebdo).toBe(40)
    expect(BAREME_BJ.tauxPalier1).toBe(12)
    expect(BAREME_BJ.tauxPalier2).toBe(35)
    //  ⚠️ La source doit être le PAYS. Si elle retombait sur `defaut_produit`,
    //     25/50 % seraient présentés comme du droit béninois.
    expect(BAREME_BJ.source).toBe('pays')
  })
})

describe('la semaine d’Emma BAYLE (9-10 décembre 2026)', () => {
  const semaineEmma = [
    { dateStr: '2026-12-09', totalSeconds: heures(1 + 25 / 60) },
    { dateStr: '2026-12-10', totalSeconds: heures(12 + 27 / 60) },
  ]

  it('13 h 53 sur la semaine ne déclenchent AUCUNE heure supplémentaire', () => {
    const r = controlerSemaines({ jours: semaineEmma, bareme: BAREME_BJ })
    expect(r.semaines).toHaveLength(1)
    expect(r.semaines[0].heuresTravaillees).toBeCloseTo(13.87, 1)
    //  ⚠️ C'est le cœur du malentendu : l'écran journalier annonçait 13 h 53
    //     d'heures sup pour le même travail.
    expect(r.total.heuresSupp).toBe(0)
  })

  it('alors que le décompte au jour en annonçait 13 h 53', () => {
    //  On rejoue le calcul journalier tel que l'écran le fait : seuil 8 h.
    const SEUIL = 8
    const auJour = semaineEmma.reduce(
      (somme, j) => somme + Math.max(0, j.totalSeconds / 3600 - SEUIL),
      0,
    )
    //  (1,42 − 8 → 0) + (12,45 − 8 → 4,45) = 4 h 27, et non 13 h 53.
    //  ⚠️ Le 13 h 53 de l'écran venait du SEUIL À ZÉRO (horaires incomplets),
    //     pas du seuil de 8 h. Les deux défauts se cumulaient.
    expect(auJour).toBeCloseTo(4.45, 1)
  })
})

describe('le décompte hebdomadaire fait ce que le journalier ne peut pas', () => {
  it('compense une journée courte par une journée longue dans la même semaine', () => {
    //  4 journées de 9 h = 36 h : sous le seuil, donc zéro heure sup.
    //  Au jour, ces mêmes journées donneraient 4 × 1 h = 4 h.
    const quatreNeuf = [7, 8, 9, 10].map((j) => ({
      dateStr: `2026-12-${String(j).padStart(2, '0')}`,
      totalSeconds: heures(9),
    }))
    const r = controlerSemaines({ jours: quatreNeuf, bareme: BAREME_BJ })
    expect(r.total.heuresSupp).toBe(0)
  })

  it('déclenche à la 41e heure, pas avant', () => {
    const quarante = [{ dateStr: '2026-12-07', totalSeconds: heures(40) }]
    expect(controlerSemaines({ jours: quarante, bareme: BAREME_BJ }).total.heuresSupp).toBe(0)

    const quaranteUn = [{ dateStr: '2026-12-07', totalSeconds: heures(41) }]
    const r = controlerSemaines({ jours: quaranteUn, bareme: BAREME_BJ })
    expect(r.total.heuresSupp).toBeCloseTo(1, 5)
    expect(r.total.palier2).toBe(0)
  })

  it('bascule au second palier au-delà de 48 h', () => {
    const cinquante = [{ dateStr: '2026-12-07', totalSeconds: heures(50) }]
    const r = controlerSemaines({ jours: cinquante, bareme: BAREME_BJ })
    //  8 h au premier palier (41→48), 2 h au second (49→50).
    expect(r.total.palier1).toBeCloseTo(8, 5)
    expect(r.total.palier2).toBeCloseTo(2, 5)
    expect(r.total.heuresSupp).toBeCloseTo(10, 5)
  })

  it('ne mélange pas deux semaines : 30 h + 30 h ne font pas 60 h', () => {
    //  ⚠️ Le piège du décompte au mois : 60 h réelles découpées en 2 × 30 h
    //     ne déclenchent rien, et c'est CORRECT ici car ce sont deux semaines.
    const deuxSemaines = [
      { dateStr: '2026-12-07', totalSeconds: heures(30) }, // semaine du 7
      { dateStr: '2026-12-14', totalSeconds: heures(30) }, // semaine du 14
    ]
    const r = controlerSemaines({ jours: deuxSemaines, bareme: BAREME_BJ })
    expect(r.semaines).toHaveLength(2)
    expect(r.total.heuresSupp).toBe(0)
  })

  it('regroupe lundi → dimanche, même à cheval sur deux mois', () => {
    const r = controlerSemaines({
      jours: [
        { dateStr: '2026-12-31', totalSeconds: heures(20) }, // jeudi
        { dateStr: '2027-01-01', totalSeconds: heures(25) }, // vendredi
      ],
      bareme: BAREME_BJ,
    })
    //  45 h sur la MÊME semaine (lundi 28/12 → dimanche 3/01).
    expect(r.semaines).toHaveLength(1)
    expect(r.semaines[0].lundi).toBe('2026-12-28')
    expect(r.total.heuresSupp).toBeCloseTo(5, 5)
  })
})
