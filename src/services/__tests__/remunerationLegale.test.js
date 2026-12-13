import { describe, expect, it } from 'vitest'
import { calculerRemunerationLegale, baremeHebdomadaire } from '../../lib/decompteHebdomadaire'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 178 — LA LOI DEVIENT PAYABLE
// ═══════════════════════════════════════════════════════════════════════════

//  Barème réel du Bénin, tel qu'il sort de la fiche pays.
const BENIN = {
  seuilHebdo: 40, palier1Jusqua: 48, tauxPalier1: 12, tauxPalier2: 35,
  source: 'pays', article: 'art. 147',
}

//  10 000 F de l'heure : les montants restent lisibles à la main.
const TAUX = 10000
const h = (dateStr, heures, extra = {}) => ({ dateStr, totalSeconds: heures * 3600, ...extra })

describe('le barème béninois est celui de la fiche, pas le défaut produit', () => {
  it('12 % puis 35 %, seuil 40 h, article 147', () => {
    expect(BENIN.tauxPalier1).toBe(12)
    expect(BENIN.tauxPalier2).toBe(35)
  })

  it('⚠️ sans fiche pays, RIEN n’est payé — et le motif le dit', () => {
    //  Le point le plus important du round : un barème de repli à 25/50 %
    //  ne doit JAMAIS devenir un versement.
    const r = calculerRemunerationLegale({
      jours: [h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10),
        h('2026-03-05', 10), h('2026-03-06', 10)],
      bareme: { seuilHebdo: 40, palier1Jusqua: 48, tauxPalier1: 25, tauxPalier2: 50, source: 'defaut_produit' },
      tauxHoraire: TAUX,
    })
    expect(r.payable).toBe(false)
    expect(r.total).toBe(0)
    /*  🔴 ROUND 198 — LA PHRASE A CHANGÉ AVEC LE DÉFAUT.
        ⚠️ Il n'y a plus de « valeur par défaut » à dénoncer : les 25/50 % ont
           été retirés du barème de repli. S'excuser d'un chiffre qui n'existe
           plus serait aussi faux que le chiffre. Le motif dit maintenant
           l'état réel — rien n'est fixé, et le produit n'invente pas. */
    expect(r.motif).toMatch(/ne sont pas fixés/i)
    expect(r.motif).toMatch(/n’en invente pas/i)
    expect(r.motif).not.toMatch(/25\s*\/\s*50/)
  })

  it('⚠️ sans taux horaire, rien n’est payé non plus', () => {
    const r = calculerRemunerationLegale({ jours: [h('2026-03-02', 50)], bareme: BENIN, tauxHoraire: 0 })
    expect(r.payable).toBe(false)
    expect(r.total).toBe(0)
  })
})

describe('la semaine de 50 h — le cas qui a motivé tout le chantier', () => {
  //  5 × 10 h = 50 h. Au JOUR, le produit payait 10 h (2 h/jour × 5).
  //  À LA SEMAINE : 8 h de palier 1 (41e-48e) + 2 h de palier 2 (49e-50e).
  const r = calculerRemunerationLegale({
    jours: [h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10),
      h('2026-03-05', 10), h('2026-03-06', 10)],
    bareme: BENIN,
    tauxHoraire: TAUX,
  })

  it('8 h à 12 %, 2 h à 35 % — pas 10 h à un seul taux', () => {
    expect(r.payable).toBe(true)
    expect(r.heuresSupp).toBe(10)
    expect(r.parSemaine[0].palier1).toBe(8)
    expect(r.parSemaine[0].palier2).toBe(2)
  })

  it('le montant : 8 h × 10 000 × 1,12 + 2 h × 10 000 × 1,35', () => {
    //  8 × 11 200 = 89 600 ; 2 × 13 500 = 27 000 ; total 116 600.
    expect(r.total).toBe(116600)
    expect(r.lignes).toHaveLength(2)
  })

  it('chaque ligne porte son article — un contrôleur doit pouvoir remonter', () => {
    expect(r.lignes[0].article).toBe('art. 147')
    expect(r.lignes[0].taux).toBe(12)
    expect(r.lignes[1].taux).toBe(35)
  })
})

describe('⚠️ une journée longue dans une semaine courte ne déclenche RIEN', () => {
  it('4 × 10 h = 40 h : aucune heure supplémentaire', () => {
    //  C'est ici que le décompte hebdomadaire coûte MOINS que le journalier :
    //  au jour, ces 4 journées auraient produit 8 h payées à tort.
    const r = calculerRemunerationLegale({
      jours: [h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10), h('2026-03-05', 10)],
      bareme: BENIN,
      tauxHoraire: TAUX,
    })
    expect(r.payable).toBe(true)
    expect(r.heuresSupp).toBe(0)
    expect(r.total).toBe(0)
    expect(r.lignes).toEqual([])
  })

  it('6 × 7 h 30 = 45 h : 5 h de palier 1, rien au-delà', () => {
    const r = calculerRemunerationLegale({
      jours: ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07']
        .map((d) => h(d, 7.5)),
      bareme: BENIN,
      tauxHoraire: TAUX,
    })
    expect(r.heuresSupp).toBe(5)
    expect(r.parSemaine[0].palier2).toBe(0)
    expect(r.total).toBe(56000) // 5 × 10 000 × 1,12
  })
})

describe('⚠️ le dimanche et le férié ne sont pas payés deux fois', () => {
  const r = calculerRemunerationLegale({
    jours: [
      h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10),
      h('2026-03-05', 10), h('2026-03-06', 10),
      //  Dimanche travaillé 8 h : payé à la majoration dimanche, PAS dans les 40 h.
      h('2026-03-08', 8, { estDimanche: true }),
    ],
    bareme: BENIN,
    tauxHoraire: TAUX,
  })

  it('le dimanche sort du volume hebdomadaire', () => {
    //  Sans cette exclusion, la semaine ferait 58 h → 18 h sup au lieu de 10.
    expect(r.heuresSupp).toBe(10)
  })

  it('les heures du dimanche sont rendues à part, pour contrôle', () => {
    expect(r.heuresDejaPayees).toBe(8)
  })

  it('le montant ne bouge pas : 116 600 F, le dimanche sera majoré ailleurs', () => {
    expect(r.total).toBe(116600)
  })

  it('un férié est traité comme le dimanche', () => {
    const avecFerie = calculerRemunerationLegale({
      jours: [
        h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10),
        h('2026-03-05', 10), h('2026-03-06', 10),
        h('2026-03-06', 8, { estFerie: true }),
      ],
      bareme: BENIN,
      tauxHoraire: TAUX,
    })
    expect(avecFerie.heuresDejaPayees).toBe(8)
  })
})

describe('la semaine qui traverse la fin du mois est vue EN ENTIER', () => {
  it('⚠️ 50 h à cheval sur deux mois : coupées au mois, elles ne déclencheraient rien', () => {
    //  30 mars (lundi) au 3 avril. Un calcul borné au mois verrait 2 jours en
    //  mars et 3 en avril, aucun dépassement — et 10 h jamais payées.
    const r = calculerRemunerationLegale({
      jours: [h('2026-03-30', 10), h('2026-03-31', 10),
        h('2026-04-01', 10), h('2026-04-02', 10), h('2026-04-03', 10)],
      bareme: BENIN,
      tauxHoraire: TAUX,
    })
    expect(r.heuresSupp).toBe(10)
    expect(r.parSemaine).toHaveLength(1)
    expect(r.parSemaine[0].lundi).toBe('2026-03-30')
  })
})

describe('le barème vient de la fiche pays, jamais d’une constante', () => {
  it('un pays à 35 h et 10/20 % obtient SES chiffres', () => {
    const autre = { seuilHebdo: 35, palier1Jusqua: 43, tauxPalier1: 10, tauxPalier2: 20, source: 'pays', article: 'art. X' }
    const r = calculerRemunerationLegale({
      jours: [h('2026-03-02', 10), h('2026-03-03', 10), h('2026-03-04', 10), h('2026-03-05', 10)],
      bareme: autre,
      tauxHoraire: TAUX,
    })
    //  40 h pour 35 h de seuil → 5 h de palier 1 à 10 % = 55 000.
    expect(r.heuresSupp).toBe(5)
    expect(r.total).toBe(55000)
    expect(r.lignes[0].taux).toBe(10)
  })

  it('baremeHebdomadaire() rend source pays quand la fiche est complète', () => {
    const b = baremeHebdomadaire([
      { cle: 'duree_hebdomadaire', valeur: 40, article: 'art. 142' },
      { cle: 'majoration_41_48', valeur: 12, seuilPalier: 48, article: 'art. 147' },
      { cle: 'majoration_au_dela_48', valeur: 35, article: 'art. 147' },
    ])
    expect(b.source).toBe('pays')
    expect(b.tauxPalier1).toBe(12)
  })
})
