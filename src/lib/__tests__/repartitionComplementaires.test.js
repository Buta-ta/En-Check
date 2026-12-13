import { describe, it, expect } from 'vitest'
import { repartirParJour } from '../repartitionComplementaires'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 194 — QUEL JOUR PORTE LES HEURES COMPLÉMENTAIRES
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE FICHIER DÉFEND UNE LECTURE, PAS UN CONFORT DE CALCUL.
//    « Au-delà de la durée prévue au contrat » se lit dans l'ordre du temps :
//    les heures deviennent complémentaires le jour où le contrat est franchi.
//    Un prorata serait plus « juste » à l'œil et faux en droit : il inventerait
//    des fractions d'heure que personne n'a travaillées.
// ═══════════════════════════════════════════════════════════════════════════

const semaine = (heuresParJour, debut = '2026-03-02') => {
  const jours = []
  const d = new Date(`${debut}T12:00:00Z`)
  heuresParJour.forEach((h, i) => {
    const jour = new Date(d)
    jour.setUTCDate(d.getUTCDate() + i)
    jours.push({ dateStr: jour.toISOString().slice(0, 10), heures: h })
  })
  return jours
}

describe('1. Une semaine à 25 h pour un contrat de 20 h', () => {
  const r = repartirParJour({
    jours: semaine([5, 5, 5, 5, 5]),
    heuresContractuelles: 20,
    dureeLegale: 40,
  })

  it('5 h complémentaires au total', () => {
    expect(r.total).toBe(5)
  })

  it('🔴 les 5 h sont TOUTES sur le vendredi — le jour où le contrat est franchi', () => {
    //  Lundi→jeudi = 20 h, exactement le contrat. Vendredi, la 1re heure est
    //  déjà au-delà : les 5 h du vendredi sont complémentaires.
    const vendredi = r.parJour[4]
    expect(vendredi.dateStr).toBe('2026-03-06')
    expect(vendredi.complementaires).toBe(5)
  })

  it('les quatre premiers jours n’en portent aucune', () => {
    for (const j of r.parJour.slice(0, 4)) {
      expect(j.complementaires).toBe(0)
    }
  })
})

describe('2. ⚠️ Une semaine à cheval : samedi travaille, tout ne tombe pas au dernier jour', () => {
  const r = repartirParJour({
    jours: semaine([6, 6, 6, 6, 6]),
    heuresContractuelles: 25,
    dureeLegale: 40,
  })

  it('5 h complémentaires au total', () => {
    expect(r.total).toBe(5)
  })

  it('elles se répartissent sur les jours qui franchissent le contrat', () => {
    //  Cumuls : 6, 12, 18, 24, 30.
    //  Contrat 25 : la 4e journée franchit (24 → 30). 1 h avant le seuil,
    //  donc 5 h complémentaires ce jour-là.
    expect(r.parJour[4].complementaires).toBe(5)
  })
})

describe('3. 🔴 Le mur légal arrête la tranche', () => {
  const r = repartirParJour({
    jours: semaine([10, 10, 10, 10, 10]),
    heuresContractuelles: 20,
    dureeLegale: 40,
  })

  it('les complémentaires s’arrêtent à 40 h : 20 h, pas 30', () => {
    expect(r.total).toBe(20)
  })

  it('⚠️ au-delà de 40 h, ce sont des SUPPLÉMENTAIRES, et elles sont rendues à part', () => {
    //  Une semaine de 50 h pour un contrat de 20 : 20 h complémentaires
    //  (20→40) et 10 h supplémentaires (40→50). Les compter toutes en
    //  complémentaires les paierait au taux conventionnel au lieu du taux
    //  légal des heures sup — un écart de paie silencieux.
    const sup = r.parJour.reduce((a, j) => a + j.supplementaires, 0)
    expect(sup).toBe(10)
  })

  it('aucune heure n’est comptée deux fois', () => {
    const toutes = r.parJour.reduce((a, j) => a + j.complementaires + j.supplementaires, 0)
    expect(toutes).toBe(30) // 20 compl. + 10 sup. = 30 h au-delà du contrat
  })
})

describe('4. Le contrat franchi au milieu d’une journée', () => {
  const r = repartirParJour({
    jours: [
      { dateStr: '2026-03-02', heures: 8 },
      { dateStr: '2026-03-03', heures: 8 },
      { dateStr: '2026-03-04', heures: 8 },
    ],
    heuresContractuelles: 20,
    dureeLegale: 40,
  })

  it('mercredi porte 4 h complémentaires (20 → 24)', () => {
    //  Cumuls : 8, 16, 24. Le contrat est franchi pendant le mercredi, à la
    //  4e heure de la journée. Les 4 h restantes sont complémentaires.
    expect(r.parJour[2].complementaires).toBe(4)
    expect(r.total).toBe(4)
  })
})

describe('5. ⚠️ Une durée contractuelle inconnue ne suppose RIEN', () => {
  const r = repartirParJour({
    jours: semaine([5, 5, 5, 5, 5]),
    heuresContractuelles: null,
  })

  it('aucune heure déclarée complémentaire', () => {
    //  Supposer un temps plein nierait les heures dues ; supposer que tout est
    //  complémentaire paierait trop. On ne dit rien.
    expect(r.total).toBe(0)
    expect(r.contratConnu).toBe(false)
  })

  it('les journées sont rendues quand même, pour que le constat les montre', () => {
    expect(r.parJour).toHaveLength(5)
    expect(r.parJour[0].heures).toBe(5)
  })
})

describe('6. L’ordre des jours ne dépend pas de l’ordre d’arrivée', () => {
  it('🔴 une semaine transmise à l’envers donne le MÊME résultat', () => {
    //  Sans tri, les heures complémentaires tomberaient sur le mauvais jour —
    //  et, avec deux taux dans le mois, au mauvais taux.
    const ordonne = repartirParJour({
      jours: semaine([5, 5, 5, 5, 5]), heuresContractuelles: 20, dureeLegale: 40,
    })
    const desordre = repartirParJour({
      jours: [...semaine([5, 5, 5, 5, 5])].reverse(), heuresContractuelles: 20, dureeLegale: 40,
    })
    expect(desordre.total).toBe(ordonne.total)
    expect(desordre.parJour.map((j) => j.dateStr)).toEqual(ordonne.parJour.map((j) => j.dateStr))
    expect(desordre.parJour[4].complementaires).toBe(5)
  })
})

describe('7. Un temps plein reste sans heures complémentaires', () => {
  const r = repartirParJour({
    jours: semaine([8, 8, 8, 8, 8]), heuresContractuelles: 40, dureeLegale: 40,
  })
  it('40 h pour un contrat de 40 h : rien', () => {
    expect(r.total).toBe(0)
  })
})
