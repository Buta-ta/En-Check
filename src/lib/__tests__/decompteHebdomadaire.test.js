import { describe, expect, it } from 'vitest'
import {
  baremeHebdomadaire,
  tranchesLegales,
  controlerSemaines,
  etatContingent,
  calculerRemunerationLegale,
} from '../decompteHebdomadaire'
import { reglesPays } from '../conformiteTempsTravail'

// ═══════════════════════════════════════════════════════════════════════════
//  LE DÉCOMPTE HEBDOMADAIRE, CONTRE LE TEXTE
// ═══════════════════════════════════════════════════════════════════════════
//
//  Décision du fondateur (24/10/2026) : décompte à la semaine.
//  Chaque test ci-dessous correspond à une phrase d'un article, et le dit.

const REGLES_BJ = reglesPays('BJ', 'heures_supplementaires')

describe('le barème est LU dans la fiche pays, pas écrit en dur', () => {
  it('rend 12 % puis 35 % — les deux paliers de l’article 147', () => {
    const b = baremeHebdomadaire(REGLES_BJ)
    expect(b.tauxPalier1).toBe(12)
    expect(b.tauxPalier2).toBe(35)
    expect(b.source).toBe('pays')
    expect(b.article).toContain('147')
  })

  it('sans règles pays, le repli dit qu’il est un repli', () => {
    //  ⚠️ Un barème de repli présenté comme légal serait une invention.
    const b = baremeHebdomadaire([])
    expect(b.source).toBe('defaut_produit')
    expect(b.article).toBeNull()
  })

  it('🔴 ROUND 198 — le repli ne porte AUCUN taux', () => {
    //  ⚠️ CE TEST A REMPLACÉ UN TEST QUI EXIGEAIT 25 / 50.
    //     Ces deux valeurs ne venaient d'aucun texte du dépôt : l'article 147
    //     dit 12 % puis 35 %. Les laisser en repli, c'était produire un nombre
    //     crédible et faux pour tout pays sans fiche lue — et un chiffre faux
    //     qui s'affiche finit par se citer.
    const b = baremeHebdomadaire([])
    expect(b.tauxPalier1).toBeNull()
    expect(b.tauxPalier2).toBeNull()
  })

  it('le repli garde le SEUIL de 40 h — une frontière, pas un taux', () => {
    //  ⚠️ 40 h reste utile : `tranchesLegales` en a besoin pour découper une
    //     semaine. C'est la durée légale de l'article 142, et elle est vraie.
    const b = baremeHebdomadaire([])
    expect(b.seuilHebdo).toBe(40)
  })

  it('⚠️ un taux nul et une absence de taux ne se confondent pas', () => {
    //  Zéro serait une règle (« la convention ne majore rien ») ; null dit
    //  « rien n'est fixé ». Les confondre ferait payer au taux horaire nu.
    const b = baremeHebdomadaire([])
    expect(b.tauxPalier1).not.toBe(0)
    expect(b.tauxPalier1).toBeNull()
  })

  it('le motif du repli explique l’absence, il ne s’excuse pas d’un chiffre', () => {
    const b = baremeHebdomadaire([])
    expect(b.motif).toMatch(/ne sont pas fixés/i)
    expect(b.motif).not.toMatch(/25|50/)
  })
})

describe('les tranches légales de l’article 147', () => {
  const b = baremeHebdomadaire(REGLES_BJ)

  it('40 h pile ne donnent aucune heure supplémentaire', () => {
    const t = tranchesLegales(40, b)
    expect(t.heuresSupp).toBe(0)
    expect(t.tauxParTranche).toHaveLength(0)
  })

  it('45 h donnent 5 h au premier palier, zéro au second', () => {
    //  « 12 % de la 41e à la 48e heure »
    const t = tranchesLegales(45, b)
    expect(t.palier1).toBe(5)
    expect(t.palier2).toBe(0)
    expect(t.tauxParTranche).toEqual([{ palier: 1, heures: 5, taux: 12 }])
  })

  it('50 h donnent 8 h à 12 % PUIS 2 h à 35 %', () => {
    //  C'est exactement le cas que le décompte au jour ratait : il payait
    //  10 h au taux de 12 % et ne déclenchait jamais le second palier.
    const t = tranchesLegales(50, b)
    expect(t.palier1).toBe(8)
    expect(t.palier2).toBe(2)
    expect(t.tauxParTranche).toEqual([
      { palier: 1, heures: 8, taux: 12 },
      { palier: 2, heures: 2, taux: 35 },
    ])
  })

  it('une tranche à zéro heure n’est PAS émise', () => {
    //  Un bulletin qui affiche « 0 h à 35 % » fait croire à une majoration.
    const t = tranchesLegales(42, b)
    expect(t.tauxParTranche.every((x) => x.heures > 0)).toBe(true)
    expect(t.tauxParTranche).toHaveLength(1)
  })
})

describe('la semaine est lundi → dimanche, y compris à cheval sur deux mois', () => {
  it('une semaine à cheval est vue EN ENTIER', () => {
    //  ⚠️ 29-30 septembre + 1er-5 octobre : découpée au mois, cette semaine
    //     de 50 h deviendrait 2 × 25 h et ne déclencherait RIEN.
    const jours = [
      { dateStr: '2026-09-29', totalSeconds: 10 * 3600 },
      { dateStr: '2026-09-30', totalSeconds: 10 * 3600 },
      { dateStr: '2026-10-01', totalSeconds: 10 * 3600 },
      { dateStr: '2026-10-02', totalSeconds: 10 * 3600 },
      { dateStr: '2026-10-03', totalSeconds: 10 * 3600 },
    ]
    const c = controlerSemaines({ jours, bareme: baremeHebdomadaire(REGLES_BJ) })
    expect(c.semaines).toHaveLength(1)
    expect(c.semaines[0].lundi).toBe('2026-09-28')
    expect(c.total.heuresSupp).toBe(10)
    expect(c.total.palier2).toBe(2)
  })

  it('deux semaines distinctes ne se cumulent pas', () => {
    const jours = [
      { dateStr: '2026-10-05', totalSeconds: 41 * 3600 }, // semaine du 5
      { dateStr: '2026-10-12', totalSeconds: 41 * 3600 }, // semaine du 12
    ]
    const c = controlerSemaines({ jours, bareme: baremeHebdomadaire(REGLES_BJ) })
    expect(c.semaines).toHaveLength(2)
    expect(c.total.heuresSupp).toBe(2)
    expect(c.total.palier2).toBe(0)
  })

  it('le constat sort dans l’ordre chronologique', () => {
    const jours = [
      { dateStr: '2026-10-19', totalSeconds: 41 * 3600 },
      { dateStr: '2026-10-05', totalSeconds: 41 * 3600 },
    ]
    const c = controlerSemaines({ jours, bareme: baremeHebdomadaire(REGLES_BJ) })
    expect(c.semaines.map((s) => s.lundi)).toEqual(['2026-10-05', '2026-10-19'])
  })
})

describe('les quatre cas mesurés, vus par la semaine', () => {
  const collecter = (heuresParJour, debut = '2026-10-05') => {
    const base = new Date(`${debut}T12:00:00`)
    return heuresParJour.map((h, i) => {
      const d = new Date(base)
      d.setDate(d.getDate() + i)
      return {
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        totalSeconds: h * 3600,
      }
    })
  }
  const b = baremeHebdomadaire(REGLES_BJ)

  it('CAS 1 — 6 × 7 h 30 = 45 h : 5 h dues, là où le jour n’en voyait aucune', () => {
    const c = controlerSemaines({ jours: collecter([7.5, 7.5, 7.5, 7.5, 7.5, 7.5]), bareme: b })
    expect(c.total.heuresSupp).toBe(5)
    expect(c.total.palier1).toBe(5)
  })

  it('CAS 2 — 4 × 10 h = 40 h : ZÉRO heure due, là où le jour en payait 8', () => {
    const c = controlerSemaines({ jours: collecter([10, 10, 10, 10]), bareme: b })
    expect(c.total.heuresSupp).toBe(0)
  })

  it('CAS 3 — 5 × 10 h = 50 h : 8 h à 12 % + 2 h à 35 %', () => {
    const c = controlerSemaines({ jours: collecter([10, 10, 10, 10, 10]), bareme: b })
    expect(c.total.palier1).toBe(8)
    expect(c.total.palier2).toBe(2)
  })

  it('CAS 4 — 5 × 9 h = 45 h : les deux méthodes s’accordent', () => {
    const c = controlerSemaines({ jours: collecter([9, 9, 9, 9, 9]), bareme: b })
    expect(c.total.heuresSupp).toBe(5)
  })
})

describe('le contingent de l’article 145', () => {
  it('240 h pour une année pleine', () => {
    const e = etatContingent({ contingentAnnuel: 240, heuresSuppAnnee: 240 })
    expect(e.contingentProratise).toBe(240)
    expect(e.depasse).toBe(false)
  })

  it('⚠️ un CDD de six mois a 120 h, pas 240 — art. 145 al. 1', () => {
    const e = etatContingent({ contingentAnnuel: 240, heuresSuppAnnee: 130, moisPresence: 6 })
    expect(e.contingentProratise).toBe(120)
    expect(e.depasse).toBe(true)
    expect(e.texte).toContain('AUTORISATION')
    //  ⚠️ Le libellé ne doit jamais PRÉSENTER 240 h comme un maximum.
    //     Une négation est permise (« ce n'est pas un maximum ») : c'est même
    //     la formulation juste. Ce qui est interdit, c'est l'affirmation.
    expect(e.texte).not.toMatch(/maximum (de|annuel)|plafond (de|annuel)|maximum est/i)
  })

  it('sans contingent déclaré, le module ne compare rien', () => {
    const e = etatContingent({ contingentAnnuel: null })
    expect(e.connu).toBe(false)
  })
})

describe('🔴 ROUND 198 — le versement refuse un barème sans taux', () => {
  it('un repli à taux nuls n’est JAMAIS versé', () => {
    const r = calculerRemunerationLegale({
      jours: [
        { dateStr: '2026-06-01', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-02', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-03', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-04', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-05', totalSeconds: 9 * 3600 },
      ],
      bareme: baremeHebdomadaire([]),
      tauxHoraire: 1000,
    })
    expect(r.payable).toBe(false)
    expect(r.total).toBe(0)
    expect(r.lignes).toEqual([])
  })

  it('le motif ne parle plus de « valeurs par défaut du produit »', () => {
    //  ⚠️ Il n'y a plus de valeurs par défaut : s'excuser d'un chiffre qui
    //     n'existe plus serait aussi faux que le chiffre.
    const r = calculerRemunerationLegale({ jours: [], bareme: baremeHebdomadaire([]), tauxHoraire: 1000 })
    expect(r.motif).not.toMatch(/25\s*\/\s*50/)
    expect(r.motif).toMatch(/n’en invente pas|n'en invente pas/i)
  })

  it('avec un vrai barème pays, le calcul reste intact', () => {
    const r = calculerRemunerationLegale({
      jours: [
        { dateStr: '2026-06-01', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-02', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-03', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-04', totalSeconds: 9 * 3600 },
        { dateStr: '2026-06-05', totalSeconds: 9 * 3600 },
      ],
      bareme: baremeHebdomadaire(REGLES_BJ),
      tauxHoraire: 1000,
    })
    expect(r.payable).toBe(true)
    expect(r.total).toBeGreaterThan(0)
    //  ⚠️ Le motif de refus est `null` quand tout est versé — pas « absent ».
    expect(r.motif).toBeNull()
  })
})
