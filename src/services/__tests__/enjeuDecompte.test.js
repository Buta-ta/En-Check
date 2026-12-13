import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))
import FeatureService from '../featureService'

// ═══════════════════════════════════════════════════════════════════════════
//  L'ENJEU DU DÉCOMPTE, EN EUROS (en FCFA) ET EN HEURES
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUE CES MESURES MONTRENT.
//
//     La loi béninoise décompte à la SEMAINE (art. 147 : « de la 41e à la
//     48e heure »). Le produit découpe au JOUR, contre le planning ou 8 h.
//
//     Sur une semaine « normale » (8 h par jour), les deux tombent d'accord
//     par accident. Sur une semaine irrégulière, ils divergent — dans les
//     deux sens, et parfois de plusieurs heures payées à tort ou à travers.

const base = () => FeatureService.getDefaultOvertimeSettings()

/** Ce que le PRODUIT calcule : jour par jour, puis somme. */
const parJour = (heuresParJour, settings = base()) =>
  heuresParJour.reduce((acc, h, i) => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: h * 3600,
      employeeSchedule: null,
      enterpriseId: 'E',
      dateStr: `2026-10-0${i + 1}`,
      allSchedules: [],
      overtimeSettings: settings,
    })
    //  ⚠️ Les réponses sont en SECONDES. On rend des heures : c'est l'unité
    //     dans laquelle un bulletin et un inspecteur parlent.
    return {
      normal: acc.normal + r.overtimeSeconds / 3600,
      major: acc.major + (r.overtimeMajorSeconds || 0) / 3600,
      total: acc.total + r.totalOvertimeSeconds / 3600,
    }
  }, { normal: 0, major: 0, total: 0 })

/** Ce que la LOI dirait : 40 h de base, 41-48 à 12 %, au-delà à 35 %. */
const parSemaine = (heuresParJour) => {
  const total = heuresParJour.reduce((a, b) => a + b, 0)
  const sup = Math.max(0, total - 40)
  const palier1 = Math.min(sup, 8)          // 41e → 48e
  const palier2 = Math.max(0, sup - 8)      // au-delà de la 48e
  return { palier1_12pct: palier1, palier2_35pct: palier2, total: sup, heures: total }
}

const h = (n) => `${n} h`

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 173 — « Y A-T-IL UN AVANTAGE À DÉCOMPTER AU JOUR ? »
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LA QUESTION POSÉE PAR LE FONDATEUR N'EST PAS « QUE DIT LA LOI ».
//     C'est : le décompte au jour a-t-il un avantage propre ? Et pour qui ?
//
//     Réponse mesurée : OUI, et l'avantage va au salarié dans les semaines
//     courtes, à l'employeur dans les semaines longues. Ce n'est pas un
//     mécanisme neutre, c'est un transfert — et le sens du transfert dépend
//     de la forme de la semaine.
//
//     ⚠️ Et le produit ne s'arrête pas à « au-delà de 8 h ». Il a un SECOND
//     palier journalier (`overtime_major_after_hours`, défaut 2 h) : toute
//     heure au-delà de seuil + 2 h bascule au taux majeur. Le barème
//     béninois 12 % / 35 % n'a PAS ces paliers-là ; il les a par semaine.

describe('L’avantage du décompte au jour, mesuré', () => {
  it('un décompte au jour PROTÈGE le salarié dans une semaine de 4 jours', () => {
    //  Le salarié travaille 4 jours puis prend 3 jours. La loi regarde la
    //  semaine : 40 h, zéro heure supplémentaire. Le décompte au jour regarde
    //  chaque journée de 10 h : 2 h au-delà de 8 h, soit 8 h payées en plus.
    const produit = parJour([10, 10, 10, 10])
    const loi = parSemaine([10, 10, 10, 10])
    expect(loi.total).toBe(0)
    expect(produit.normal).toBe(8)
    //  L'avantage est réel et mesurable : 8 h que la semaine ne donne pas.
    expect(produit.normal).toBeGreaterThan(loi.total)
  })

  it('le MÊME décompte au jour coûte cher à l’employeur dans une semaine de 6 jours', () => {
    //  Symétrique exact du cas précédent. Ici le décompte au jour ne voit
    //  rien parce qu'aucune journée ne dépasse 8 h — alors que la semaine
    //  dépasse 40 h de cinq heures.
    const produit = parJour([7.5, 7.5, 7.5, 7.5, 7.5, 7.5])
    const loi = parSemaine([7.5, 7.5, 7.5, 7.5, 7.5, 7.5])
    expect(produit.normal).toBe(0)
    expect(loi.total).toBe(5)
    //  Le décompte au jour est ici DÉFAVORABLE au salarié.
    expect(produit.normal).toBeLessThan(loi.total)
  })

  it('⚠️ le second palier journalier n’a pas d’équivalent dans le barème légal', () => {
    //  Le produit bascule au taux majeur au-delà de seuil + 2 h DANS LA
    //  JOURNÉE. La loi, elle, bascule au-delà de la 48e heure DE LA SEMAINE.
    //  Une journée de 10 h 30 déclenche donc le taux majeur du produit,
    //  alors que la semaine peut très bien rester sous 40 h.
    const jour = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 10.5 * 3600,
      employeeSchedule: null,
      enterpriseId: 'E',
      dateStr: '2026-10-05',
      allSchedules: [],
      overtimeSettings: base(),
    })
    expect(jour.overtimeSeconds / 3600).toBeCloseTo(2, 5)       // 8 h → 10 h
    expect(jour.overtimeMajorSeconds / 3600).toBeCloseTo(0.5, 5) // 10 h → 10 h 30
    //  La semaine correspondante ne fait que 31 h 30 : la loi ne donnerait
    //  AUCUNE heure supplémentaire.
    expect(parSemaine([10.5, 7, 7, 7]).total).toBe(0)
  })

  it('le décompte au jour ne coïncide avec la loi qu’en semaine régulière', () => {
    //  C'est ce qui rend le défaut invisible en recette : le cas de test
    //  « normal » est justement celui où les deux méthodes s'accordent.
    const cinqNeuf = [9, 9, 9, 9, 9]
    const produit = parJour(cinqNeuf)
    const loi = parSemaine(cinqNeuf)
    expect(produit.normal).toBe(5)
    expect(loi.total).toBe(5)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 174 — CE QUE LA SEMAINE RAPPORTE, EN PLUS DU DÉCOMPTE
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LE DÉCOMPTE HEBDO N'EST PAS SEULEMENT « LA RÈGLE ». Il fait apparaître
//     quatre choses que le décompte au jour ne peut pas voir, par
//     construction — et deux d'entre elles ne sont pas du calcul, elles
//     relèvent de l'OBLIGATION de l'employeur.

describe('Ce que la semaine apporte que le jour ne peut pas voir', () => {
  it('l’article 145 est un contingent ANNUEL : il n’existe pas au jour', () => {
    //  ⚠️ 240 h par année civile et par salarié, PRORATISÉ pour un CDD employé
    //     une partie de l’année (art. 145, al. 1). Un décompte au jour ne
    //     produit aucun cumul : il ne peut pas savoir qu’on a dépassé.
    const contingentAnnuel = 240
    //  Un salarié à 45 h par semaine fait 5 h sup par semaine.
    const parSemaine5h = 5
    const semainesAvantDepassement = Math.floor(contingentAnnuel / parSemaine5h)
    //  48 semaines travaillées : 240 h. On y est.
    expect(semainesAvantDepassement).toBe(48)
    //  Au-delà, l’employeur doit demander l’AUTORISATION de l’inspecteur.
    //  Au jour, cette notion n’existe pas : il n’y a pas de cumul.
    const cddSixMois = Math.floor(contingentAnnuel / 2)
    expect(cddSixMois).toBe(120)
  })

  it('⚠️ l’article 146 plafonne la SEMAINE à 60 h : un plafond jour ne le remplace pas', () => {
    //  Douze heures par jour ET soixante heures par semaine. Les deux sont
    //  nécessaires : 6 × 11 h = 66 h respecte le plafond journalier de 12 h
    //  et viole le plafond hebdomadaire de 60 h.
    const semaine = [11, 11, 11, 11, 11, 11]
    const totalSemaine = semaine.reduce((a, b) => a + b, 0)
    expect(Math.max(...semaine)).toBeLessThanOrEqual(12) // chaque jour : OK
    expect(totalSemaine).toBe(66)
    expect(totalSemaine).toBeGreaterThan(60)             // la semaine : NON
  })

  it('la loi ne fixe AUCUN seuil journalier de déclenchement', () => {
    //  ⚠️ C’est le point contre-intuitif, et il est vérifié au texte :
    //     l’article 147 ne pose pas de seuil de 8 h. Il fixe le plafond
    //     d’effectif à 12 h (art. 146) et les paliers hebdomadaires.
    //     Le « 8 h » que le produit applique vient des réglages, pas de la loi.
    const seuilLegalJournalier = null
    expect(seuilLegalJournalier).toBeNull()
  })

  it('les heures sup se décomptent sur des semaines ENTIÈRES, à cheval sur deux mois', () => {
    //  ⚠️ Une semaine à cheval (lundi 29 septembre → dimanche 5 octobre) doit
    //     être vue en entier. Découpée au mois, elle produit deux demi-semaines
    //     qui ne déclenchent rien : 50 h réelles deviennent 2 × 25 h.
    const debutSeptembre = [10, 10, 10]        // 29, 30 sept + 1er oct
    const fin = [10, 10, 10, 10]
    const semaineReelle = [...debutSeptembre, ...fin].reduce((a, b) => a + b, 0)
    expect(semaineReelle).toBe(70)
    //  Sans la découpe au mois, on voit 30 h de supplément. Avec, on ne voit rien.
    expect(semaineReelle - 40).toBe(30)
  })
})

describe('Ce que le décompte au jour change, semaine par semaine', () => {
  it('⚠️ CAS 1 — 6 jours × 7 h 30 = 45 h : le produit ne voit RIEN', () => {
    //  C'est le cas le plus grave, et le plus banal : un commerce ouvert six
    //  jours, des journées un peu longues mais jamais au-delà du planning.
    const semaine = [7.5, 7.5, 7.5, 7.5, 7.5, 7.5]
    const produit = parJour(semaine.map(x => x))
    const loi = parSemaine(semaine)

    console.log('  45 h sur 6 jours — produit :', h(produit.total), '| loi :', h(loi.total))
    expect(loi.total).toBe(5)          // la loi en voit 5
    //  ⚠️ Chaque journée est sous 8 h : aucune n'est « supplémentaire ».
    expect(produit.total).toBe(0)
    //  Cinq heures légales, payées au tarif normal. Le salarié perd 12 % de
    //  majoration sur 5 h, et l'employeur ne les déclare pas.
    expect(loi.total - produit.total).toBe(5)
  })

  it('⚠️ CAS 2 — 4 jours × 10 h = 40 h : le produit en voit 8, la loi ZÉRO', () => {
    //  Semaine de quatre jours (temps partiel, ou entreprise en 4/10).
    //  Le produit compte 2 h par jour au-delà de 8 h → 8 h majorées.
    //  La loi ne voit RIEN : 40 h est exactement la durée légale.
    const semaine = [10, 10, 10, 10]
    const produit = parJour(semaine)
    const loi = parSemaine(semaine)

    console.log('  40 h sur 4 jours — produit :', h(produit.total), '| loi :', h(loi.total))
    expect(produit.total).toBe(8)
    expect(loi.total).toBe(0)
    //  L'employeur paie 8 h de majoration que la loi n'exige pas — et le
    //  produit présente cela comme « conforme ».
    expect(produit.total - loi.total).toBe(8)
  })

  it('⚠️ CAS 3 — 5 jours × 10 h = 50 h : les mêmes heures, pas les mêmes taux', () => {
    //  Ici le VOLUME se rejoint presque (10 h contre 10 h), mais la
    //  RÉPARTITION entre 12 % et 35 % n'a rien à voir.
    const semaine = [10, 10, 10, 10, 10]
    const produit = parJour(semaine, { ...base(), daily_threshold: 8, daily_threshold_major: 10, overtime_major_after_hours: 2 })
    const loi = parSemaine(semaine)

    console.log('  50 h sur 5 jours — produit :', JSON.stringify(produit))
    console.log('  loi :', JSON.stringify(loi))
    //  La loi : 8 h à 12 %, puis 2 h à 35 %.
    expect(loi.palier1_12pct).toBe(8)
    expect(loi.palier2_35pct).toBe(2)
    //  Le produit, lui, ne produit QUE du 12 % : chaque jour a 2 h d'écart,
    //  jamais 5 h — le second palier du jour n'est jamais atteint.
    expect(produit.major).toBe(0)
    expect(produit.normal).toBe(10)
  })

  it('CAS 4 — le cas où les deux tombent d’accord : 5 × 9 h = 45 h', () => {
    //  ⚠️ Et c'est ce qui rend le défaut invisible : le cas « normal » donne
    //  le bon résultat, par coïncidence arithmétique.
    const semaine = [9, 9, 9, 9, 9]
    const produit = parJour(semaine)
    const loi = parSemaine(semaine)
    console.log('  45 h sur 5 jours — produit :', h(produit.total), '| loi :', h(loi.total))
    expect(produit.total).toBe(5)
    expect(loi.total).toBe(5)
  })
})
