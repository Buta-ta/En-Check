import { describe, expect, it, vi } from 'vitest'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 192 — LA LIGNE ARRIVE-T-ELLE SUR LE BULLETIN, ET AVEC QUEL MONTANT ?
// ═══════════════════════════════════════════════════════════════════════════
//  Les données de paie portent les heures ; le module sait les valoriser. Ce
//  fichier vérifie le dernier mètre : `buildPayrollSlip` écrit-il une ligne
//  d'EARNING, l'ajoute-t-il au brut, et se tait-il quand il n'y a pas de taux ?
// ═══════════════════════════════════════════════════════════════════════════

/*  ⚠️ `buildPayrollSlip` calcule AUSSI la fiscalité : sans configuration de
    paie lisible, il retombe sur son bulletin d'échec et n'écrit aucune ligne.
    Le banc doit donc fournir une configuration, pas un `null` — sinon il ne
    prouverait rien du calcul qu'il prétend vérifier. */
const CONFIG_PAIE = {
  enterprise_id: 'ENT',
  country_code: 'BJ',
  currency: 'XOF',
  hourly_divisor: 173.33,
  working_days_divisor: 22,
  taux_risques_professionnels: null,
  custom_tax_rules: null,
}
const requete = () => {
  const q = {
    select: () => q,
    eq: () => q,
    in: () => q,
    gte: () => q,
    lte: () => q,
    order: () => q,
    maybeSingle: async () => ({ data: CONFIG_PAIE, error: null }),
    single: async () => ({ data: CONFIG_PAIE, error: null }),
    range: async () => ({ data: [CONFIG_PAIE], error: null }),
  }
  return q
}
vi.mock('../../lib/db', () => ({ db: () => ({ from: requete, rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('../../lib/supabase', () => ({
  supabase: { from: requete, rpc: async () => ({ data: null, error: null }) },
}))

const { default: PayrollService } = await import('../payrollService')

const PROFIL = { salary_type: 'monthly', base_salary: 259995, hourly_divisor: 173.33 }
const REGLAGES = {
  include_overtime_in_payroll: true,
  hourly_divisor: 173.33,
}
const EMP = { id: 'E1', enterprise_id: 'ENT', first_name: 'Awa', last_name: 'D.', matricule: 'EN-1' }

const TAUX_OK = {
  taux: 10,
  nature: 'convention',
  source_reference: 'Convention collective du 17 mai 2005',
  source_preuve: 'LU',
  article_cite: 'art. 66',
  motif: null,
  date_effet: '2026-01-01',
}

/** Les données que `getEmployeeEnCheckData` produirait, sans refaire le calcul. */
function donnees({ heures = 5, taux = TAUX_OK } = {}) {
  return {
    workedDays: 5,
    totalWorkedMinutes: 25 * 60,
    totalOvertimeAllMinutes: 0, // 🔴 AUCUNE heure supplémentaire
    hoursComplementaires: null,
    heuresComplementaires: { heures, recevable: { ok: true } },
    tauxHeuresComplementaires: taux,
  }
}

async function bulletin(opts = {}) {
  return PayrollService.buildPayrollSlip({
    employee: EMP,
    profile: PROFIL,
    settings: REGLAGES,
    enCheckData: donnees(opts),
    periodStart: '2026-03-01',
    periodEnd: '2026-03-31',
    overtimeSettings: null,
  })
}

describe('1. 🔴 La ligne apparaît même sans aucune heure supplémentaire', () => {
  it('le bulletin porte une ligne d’heures complémentaires', async () => {
    const b = await bulletin()
    const lignes = (b?.earnings || []).filter((e) => e.code === 'heures_complementaires')
    expect(lignes).toHaveLength(1)
  })

  it('le montant est celui du calcul : 5 h × (259995 / 173,33) × 1,10', async () => {
    const b = await bulletin()
    const ligne = b.earnings.find((e) => e.code === 'heures_complementaires')
    const attendu = Math.round(5 * (259995 / 173.33) * 1.1)
    expect(ligne.amount).toBe(attendu)
    expect(ligne.amount).toBeGreaterThan(0)
  })

  it('⚠️ le montant entre dans le brut', async () => {
    const avec = await bulletin()
    const sans = await PayrollService.buildPayrollSlip({
      employee: EMP, profile: PROFIL, settings: REGLAGES,
      enCheckData: { ...donnees(), heuresComplementaires: { heures: 0, recevable: { ok: true } } },
      periodStart: '2026-03-01', periodEnd: '2026-03-31', overtimeSettings: null,
    })
    const ligne = avec.earnings.find((e) => e.code === 'heures_complementaires')
    expect(avec.grossSalary - sans.grossSalary).toBe(ligne.amount)
  })

  it('la ligne porte sa provenance conventionnelle', async () => {
    const b = await bulletin()
    const ligne = b.earnings.find((e) => e.code === 'heures_complementaires')
    expect(ligne.source_taux.origine).toBe('convention_saisie')
    expect(ligne.source_taux.article).toBe('art. 66')
    expect(ligne.source_taux.preuve).toBe('LU')
  })
})

describe('2. 🔴 Sans taux, AUCUNE ligne — pas une ligne à zéro', () => {
  it('le bulletin ne porte pas de ligne heures complémentaires', async () => {
    const b = await bulletin({ taux: null })
    expect((b?.earnings || []).some((e) => e.code === 'heures_complementaires')).toBe(false)
  })

  it('et le bulletin DIT quand même ce qui s’est passé', async () => {
    const b = await bulletin({ taux: null })
    expect(b.heures_complementaires).toBeTruthy()
    expect(b.heures_complementaires.payable).toBe(false)
    expect(b.heures_complementaires.raison).toBe('aucun_taux')
    expect(b.heures_complementaires.heures).toBe(5)
  })

  it('⚠️ un taux à la preuve douteuse ne produit pas de franc', async () => {
    const b = await bulletin({ taux: { ...TAUX_OK, source_preuve: 'NON_LU' } })
    expect(b.earnings.some((e) => e.code === 'heures_complementaires')).toBe(false)
    expect(b.heures_complementaires.raison).toBe('taux_a_verifier')
  })
})

describe('3. ⚠️ L’interrupteur de paie vaut aussi pour elles', () => {
  it('include_overtime_in_payroll = false → rien n’est versé', async () => {
    const b = await PayrollService.buildPayrollSlip({
      employee: EMP, profile: PROFIL,
      settings: { ...REGLAGES, include_overtime_in_payroll: false },
      enCheckData: donnees(),
      periodStart: '2026-03-01', periodEnd: '2026-03-31', overtimeSettings: null,
    })
    expect((b?.earnings || []).some((e) => e.code === 'heures_complementaires')).toBe(false)
  })
})

describe('4. Un temps plein ne change rien au bulletin', () => {
  it('zéro heure complémentaire → aucune ligne, aucun montant', async () => {
    const b = await PayrollService.buildPayrollSlip({
      employee: EMP, profile: PROFIL, settings: REGLAGES,
      enCheckData: { ...donnees(), heuresComplementaires: { heures: 0, recevable: { ok: true } } },
      periodStart: '2026-03-01', periodEnd: '2026-03-31', overtimeSettings: null,
    })
    expect(b.earnings.some((e) => e.code === 'heures_complementaires')).toBe(false)
    expect(b.heures_complementaires).toBeNull()
  })
})
