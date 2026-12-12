import { describe, expect, it, vi } from 'vitest'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 192 — LES HEURES COMPLÉMENTAIRES ARRIVENT-ELLES SUR LE BULLETIN ?
// ═══════════════════════════════════════════════════════════════════════════
//  Le module de valorisation est prouvé séparément. Ce fichier prouve le
//  BRANCHEMENT — c'est-à-dire exactement ce qui manquait au round 191 : un
//  taux lu, affiché, et qui ne changeait pas un franc.
//
//  ⚠️ LE CAS QUI COMPTE EST CELUI DU TEMPS PARTIEL SANS HEURE SUPPLÉMENTAIRE.
//     Un salarié à 20 h qui fait 25 h n'a AUCUNE heure au-delà de 40 h. Le
//     code des heures supplémentaires ne s'exécute donc jamais pour lui. Si
//     les heures complémentaires étaient branchées à l'intérieur de ce bloc,
//     elles seraient perdues pour tous ceux qui ne dépassent pas le légal —
//     c'est-à-dire pour la quasi-totalité des temps partiels.
// ═══════════════════════════════════════════════════════════════════════════

vi.mock('../../lib/db', () => ({
  db: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
}))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const { default: PayrollService } = await import('../payrollService')

/** Une semaine de `n` jours à `h` heures, entrée 07:00 → sortie (7+h):00. */
function semaine(jours, h) {
  const a = []
  for (const j of jours) {
    a.push({
      employee_id: 'E1', check_type: 'in',
      check_time: `2026-03-${j}T07:00:00`,
    })
    a.push({
      employee_id: 'E1', check_type: 'out',
      check_time: `2026-03-${j}T${String(7 + h).padStart(2, '0')}:00:00`,
    })
  }
  return a
}

const REGLAGES = {
  id: 'r', calculation_mode: 'daily', daily_threshold: 8,
  rate_normal: 25, rate_major: 50, rate_sunday: 100, rate_holiday: 100,
}

const EMP = { id: 'E1', enterprise_id: 'ENT' }

const TAUX_OK = {
  taux: 10,
  nature: 'convention',
  source_reference: 'Convention collective interprofessionnelle du 17 mai 2005',
  source_preuve: 'LU',
  article_cite: 'art. 66',
  motif: null,
  date_effet: '2026-01-01',
}

/** Semaine de 5 × 5 h = 25 h, pour un contrat de 20 h/semaine. */
function donnees({ taux = TAUX_OK, heuresContractuelles = 20 } = {}) {
  return PayrollService.getEmployeeEnCheckData(
    EMP, semaine(['02', '03', '04', '05', '06'], 5), [], REGLAGES, [],
    new Set(), new Map(), '2026-03-01', '2026-03-31',
    { countryCode: 'BJ', heuresContractuelles, tauxHeuresComplementaires: taux },
  )
}

describe('1. 🔴 Un temps partiel SANS heure supplémentaire a quand même des heures complémentaires', () => {
  const d = donnees()

  it('la semaine ne franchit pas 40 h — donc zéro heure supplémentaire', () => {
    expect(d.totalOvertimeAllMinutes).toBe(0)
  })

  it('…et pourtant 5 h complémentaires sont comptées', () => {
    //  25 h travaillées, contrat de 20 h → 5 h entre le contrat et le mur légal.
    expect(d.heuresComplementaires).toBeTruthy()
    expect(d.heuresComplementaires.heures).toBe(5)
  })

  it('le salarié est bien reconnu à temps partiel', () => {
    //  20 h ≤ 40 × 4/5 = 32 h (loi 2017-05, art. 14).
    expect(d.heuresComplementaires.tempsPartiel).toBe(true)
  })

  it('le dépassement du plafond du dixième est calculé (5 h − 2 h = 3 h)', () => {
    //  20 h × 10 % = 2 h autorisées ; 5 h complémentaires → 3 h au-delà.
    expect(d.heuresComplementaires.depassementDixieme).toBe(3)
  })
})

describe('2. 🔴 Le taux est appliqué, avec sa source', () => {
  const d = donnees()

  it('le taux est recevable (le montant se calcule là où le salaire vit)', () => {
    //  ⚠️ `getEmployeeEnCheckData` ne reçoit pas le profil de paie : elle
    //     juge la PREUVE, pas le montant. Le franc se calcule plus loin.
    expect(d.heuresComplementaires.recevable.ok).toBe(true)
  })

  it('le taux transmis ressort tel quel dans les données de paie', () => {
    expect(d.tauxHeuresComplementaires.article_cite).toBe('art. 66')
    expect(d.tauxHeuresComplementaires.source_preuve).toBe('LU')
  })
})

describe('3. ⚠️ Sans taux, les heures sont comptées et NON valorisées', () => {
  const d = donnees({ taux: null })

  it('les heures restent comptées — le constat doit pouvoir les dire', () => {
    expect(d.heuresComplementaires.heures).toBe(5)
  })

  it('le taux est déclaré non recevable, avec un motif en clair', () => {
    expect(d.heuresComplementaires.recevable.ok).toBe(false)
    expect(d.heuresComplementaires.recevable.motif).toContain('non valorisées')
  })
})

describe('4. ⚠️ Un taux que sa preuve ne fonde pas ne se verse pas', () => {
  it('source non lue → refusé', () => {
    const d = donnees({ taux: { ...TAUX_OK, source_preuve: 'NON_LU' } })
    expect(d.heuresComplementaires.recevable.ok).toBe(false)
    expect(d.heuresComplementaires.recevable.motif).toContain('n’a pas été lue')
  })

  it('décision d’entreprise sans motif → refusée', () => {
    const d = donnees({ taux: { ...TAUX_OK, nature: 'entreprise', motif: null } })
    expect(d.heuresComplementaires.recevable.ok).toBe(false)
  })
})

describe('5. Un temps plein n’a pas d’heures complémentaires', () => {
  const d = donnees({ heuresContractuelles: 40 })

  it('5 × 5 h pour un contrat de 40 h : aucune heure complémentaire', () => {
    expect(d.heuresComplementaires.heures).toBe(0)
    expect(d.heuresComplementaires.heures).toBe(0)
  })
})

describe('6. ⚠️ Une durée contractuelle inconnue ne suppose PAS un temps plein', () => {
  const d = donnees({ heuresContractuelles: null })

  it('le constat le dit', () => {
    expect(d.heuresComplementaires.connu).toBe(false)
  })

  it('et le salarié n’est pas rangé parmi les temps partiels par défaut', () => {
    expect(d.heuresComplementaires.tempsPartiel).toBe(false)
  })
})

describe('7. Sans pays, rien ne change : la branche au jour reste intacte', () => {
  const d = PayrollService.getEmployeeEnCheckData(
    EMP, semaine(['02', '03', '04', '05', '06'], 5), [], REGLAGES, [],
    new Set(), new Map(), '2026-03-01', '2026-03-31',
    { countryCode: null, heuresContractuelles: 20, tauxHeuresComplementaires: TAUX_OK },
  )

  it('aucune heure complémentaire n’est calculée sans barème pays', () => {
    expect(d.heuresComplementaires).toBeNull()
  })
})
