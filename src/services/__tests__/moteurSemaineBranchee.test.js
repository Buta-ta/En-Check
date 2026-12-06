// src/services/__tests__/moteurSemaineBranchee.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🔌 BRANCHER LE CALCUL HEBDOMADAIRE DANS LE MOTEUR
//
// CE QUI ÉTAIT CASSÉ (prouvé dans `failleHebdoMorte.test.js`)
// ────────────────────────────────────────────────────────────────────────────
//   `calculateOvertimeForEmployeeWeek()` existait, était juste, était testé
//   par 12 tests… et n'avait AUCUN appelant. Le moteur écrivait
//   `overtime: null` dans sa section semaine.
//
//   Coût mesuré : ENN-0002, semaine du 16/03/2026, 59,3 h pour un seuil de
//   48 h → 11,3 h jamais calculées.
//
// CE QUE CES TESTS VERROUILLENT
// ────────────────────────────────────────────────────────────────────────────
//   1. la semaine renvoie un vrai calcul, plus `null` ;
//   2. l'anti-double-comptage tient : une heure payée au journalier n'est pas
//      repayée au hebdomadaire ;
//   3. la règle d'affichage est RESPECTÉE, pas réinventée : quand le module
//      est coupé, on n'affiche pas d'heures sup de paie ;
//   4. le contrat de forme ne bouge pas pour les écrans existants
//      (`hours`, `total`, `days` restent des chaînes / tableaux) ;
//   5. le libellé « overtime » de chaque jour reste une CHAÎNE, car un écran
//      peut l'afficher directement — `null` ne cassait rien, un objet si.
//
// ⚠️ APPROCHE : ces tests appellent la MÊME fonction que le moteur
//   (`construireSemaine`), avec les données qu'il aurait. Tester le moteur
//   complet demanderait une base : ce serait un test d'intégration déguisé,
//   et il tomberait au premier changement de schéma. On teste donc la règle
//   isolément, en la faisant passer par le chemin réel.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'

//  Le module exporte la fabrique de semaine pour être testable. On l'importe
//  directement : si l'export disparaît, ces tests tombent — c'est voulu.
import { construireSemaine } from '../hoursCalculator'

const JOURS = [
  { dateStr: '2026-03-16', totalWorkedSeconds: 12 * 3600 }, // lundi
  { dateStr: '2026-03-17', totalWorkedSeconds: 12 * 3600 }, // mardi
  { dateStr: '2026-03-18', totalWorkedSeconds: 12 * 3600 }, // mercredi
  { dateStr: '2026-03-19', totalWorkedSeconds: 12 * 3600 }, // jeudi
  { dateStr: '2026-03-20', totalWorkedSeconds: 11.3 * 3600 }, // vendredi
]

const REGLAGES_ENNOUS = {
  daily_threshold: 8,
  daily_threshold_major: 10,
  weekly_threshold: 48,
  overtime_major_after_hours: 2,
  rate_normal: 15,
  rate_major: 20,
}

function semaine(jours, options = {}) {
  return construireSemaine({
    jours,
    //  ⚠️ `??` est un piège ici : `null ?? X` vaut X. Or « pas de réglages »
    //  est justement la valeur qu'on veut tester. On distingue donc « clé
    //  absente » (défaut du test) de « clé présente et nulle » (module coupé).
    overtimeSettings: 'overtimeSettings' in options
      ? options.overtimeSettings
      : REGLAGES_ENNOUS,
    planningActif: options.planningActif ?? true,
    seuils: options.seuils ?? null,
    attendus: options.attendus ?? null,
  })
}

describe('la semaine n’est plus muette', () => {
  it('renvoie un calcul, plus `null`', () => {
    const s = semaine(JOURS)
    expect(s).toBeTruthy()
    expect(s.supplementaires).toBeTruthy()
  })

  it('59,3 h pour un seuil de 48 h donnent 11,3 h au-delà', () => {
    //  ⚠️ C'EST LA SEMAINE RÉELLE du 16/03/2026 (ENN-0002), mesurée en
    //  production. 12+12+12+12+11,3 = 59,3 h.
    const s = semaine(JOURS)
    const total = JOURS.reduce((a, j) => a + j.totalWorkedSeconds, 0)
    expect(total / 3600).toBeCloseTo(59.3, 1)
    expect(s.supplementaires.depassementHebdoSecondes / 3600).toBeCloseTo(11.3, 1)
  })

  it('l’anti-double-comptage tient : 5 × 12 h ne paient pas 40 h', () => {
    //  Sans la soustraction, une semaine de 60 h donnerait 40 h d'heures sup
    //  au lieu de 20. Ici : 60 h sur un seuil de 48 h = 12 h de dépassement,
    //  et le journalier (4 h/jour × 5 = 20 h) le couvre déjà → complément 0.
    const j = Array.from({ length: 5 }, (_, i) => ({
      dateStr: `2026-03-${String(16 + i).padStart(2, '0')}`,
      totalWorkedSeconds: 12 * 3600,
    }))
    const s = semaine(j)
    expect(s.supplementaires.depassementHebdoSecondes / 3600).toBeCloseTo(12, 1)
    expect(s.supplementaires.supplementairesHebdoSecondes).toBe(0)
    //  Ce qui est payé reste le journalier, une seule fois.
    expect(s.supplementaires.supplementairesTotalesSecondes / 3600).toBeCloseTo(20, 1)
  })

  it('une semaine sous le seuil ne produit aucune heure sup hebdo', () => {
    const j = JOURS.map((x) => ({ ...x, totalWorkedSeconds: 7 * 3600 }))
    const s = semaine(j)
    expect(s.supplementaires.supplementairesHebdoSecondes).toBe(0)
  })
})

describe('le contrat de forme pour les écrans ne bouge pas', () => {
  it('garde `total`, `expected`, `completion`, `days`', () => {
    const s = semaine(JOURS)
    expect(typeof s.total).toBe('string')
    expect(s.expected).toBeNull()
    expect(s.completion).toBeNull()
    expect(Array.isArray(s.days)).toBe(true)
    expect(s.days).toHaveLength(5)
  })

  it('chaque jour garde `day`, `hours` et `overtime` en CHAÎNE ou null', () => {
    //  ⚠️ Un écran peut afficher `jour.overtime` tel quel. Un objet à la
    //  place d'une chaîne s'afficherait « [object Object] ».
    const s = semaine(JOURS)
    for (const d of s.days) {
      expect(typeof d.day).toBe('string')
      expect(typeof d.hours).toBe('string')
      expect(d.overtime === null || typeof d.overtime === 'string').toBe(true)
    }
  })
})

describe('la règle du module est respectée, pas réinventée', () => {
  it('module coupé : la semaine est AFFICHÉE, mais sans heures sup de paie', () => {
    //  `hoursCalculator` conditionne déjà tout calcul de paie à
    //  `hasOvertimeFeature`. La semaine ne contourne pas cette règle.
    const s = semaine(JOURS, { overtimeSettings: null })
    expect(s.supplementaires).toBeNull()
    //  Les heures travaillées restent visibles : on n'efface pas la réalité.
    expect(s.total).toBe('59h18')
  })
})

describe('les attendus de la semaine ne sont pas inventés', () => {
  it('sans planning, `expected` reste null plutôt que 0', () => {
    //  ⚠️ `0` serait un mensonge : il afficherait « 0 % d’accomplissement »
    //  au lieu de « on ne sait pas ». La distinction existe déjà dans le
    //  moteur ; on ne la casse pas en la recopiant à la main.
    const s = semaine(JOURS, { planningActif: false })
    expect(s.expected).toBeNull()
    expect(s.completion).toBeNull()
  })
})
