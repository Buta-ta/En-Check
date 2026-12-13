import { describe, expect, it, vi } from 'vitest'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 193 — LA PAIE DÉCOUPE-T-ELLE VRAIMENT LA PÉRIODE ?
// ═══════════════════════════════════════════════════════════════════════════
//  `valoriserSemaineParSemaine` est prouvé séparément. Ce fichier prouve le
//  BRANCHEMENT : est-ce que `buildPayrollSlip` écrit deux lignes quand le mois
//  traverse une révision, et une seule quand il n'en traverse pas ?
//
//  ⚠️ ET SURTOUT : est-ce que le total du brut suit ? Une valorisation juste
//     qui n'entre pas dans le brut serait un bulletin faux avec des lignes
//     exactes.
// ═══════════════════════════════════════════════════════════════════════════

const CONFIG_PAIE = { enterprise_id: 'ENT', country_code: 'BJ', currency: 'XOF', hourly_divisor: 173.33, working_days_divisor: 22 }
const requete = () => {
  const q = {
    select: () => q, eq: () => q, in: () => q, gte: () => q, lte: () => q, order: () => q,
    maybeSingle: async () => ({ data: CONFIG_PAIE, error: null }),
    single: async () => ({ data: CONFIG_PAIE, error: null }),
    range: async () => ({ data: [CONFIG_PAIE], error: null }),
  }
  return q
}
vi.mock('../../lib/db', () => ({ db: () => ({ from: requete, rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: requete, rpc: async () => ({ data: null, error: null }) } }))

const { default: PayrollService } = await import('../payrollService')

const PROFIL = { salary_type: 'monthly', base_salary: 173330 } // → 1000 F/h
const REGLAGES = { include_overtime_in_payroll: true, hourly_divisor: 173.33 }
const EMP = { id: 'E1', enterprise_id: 'ENT', first_name: 'Awa', last_name: 'D.' }

const JANVIER = {
  id: 't1', taux: 10, nature: 'convention', source_reference: 'Convention du 17 mai 2005',
  source_preuve: 'LU', article_cite: 'art. 66', date_effet: '2026-01-01',
}
const REVISION = {
  id: 't2', taux: 20, nature: 'convention', source_reference: 'Avenant du 2 mars 2026',
  source_preuve: 'LU', article_cite: 'art. 12', date_effet: '2026-03-16',
}

const MARS_DEUX_TAUX = [
  { lundi: '2026-03-02', complementaires: 2 },
  { lundi: '2026-03-09', complementaires: 2 },
  { lundi: '2026-03-16', complementaires: 2 },
  { lundi: '2026-03-23', complementaires: 2 },
]

function donnees(historique) {
  return {
    workedDays: 20,
    totalWorkedMinutes: 5000,
    totalOvertimeAllMinutes: 0,
    heuresComplementaires: {
      heures: 8,
      semainesPayables: MARS_DEUX_TAUX,
      recevable: { ok: true },
    },
    tauxHeuresComplementaires: historique ? historique[historique.length - 1] : JANVIER,
    historiqueTauxHeuresComplementaires: historique,
  }
}

async function bulletin(historique) {
  return PayrollService.buildPayrollSlip({
    employee: EMP, profile: PROFIL, settings: REGLAGES,
    enCheckData: donnees(historique),
    periodStart: '2026-03-01', periodEnd: '2026-03-31',
    overtimeSettings: null,
  })
}

const lignesHC = (b) => (b?.earnings || []).filter((e) => e.code === 'heures_complementaires')

describe('1. 🔴 Un mois qui traverse une révision porte DEUX lignes', () => {
  it('deux lignes distinctes', async () => {
    const b = await bulletin([JANVIER, REVISION])
    expect(lignesHC(b)).toHaveLength(2)
  })

  it('la première à 10 %, la seconde à 20 %', async () => {
    const b = await bulletin([JANVIER, REVISION])
    const [l1, l2] = lignesHC(b)
    expect(l1.rate).toBe(10)
    expect(l2.rate).toBe(20)
  })

  it('⚠️ les montants suivent les dates d’effet : 4 h à 10 %, 4 h à 20 %', async () => {
    const b = await bulletin([JANVIER, REVISION])
    const [l1, l2] = lignesHC(b)
    //  4 × 1000 × 1,10 = 4 400 ; 4 × 1000 × 1,20 = 4 800.
    expect(l1.amount).toBe(4400)
    expect(l2.amount).toBe(4800)
  })

  it('🔴 et le BRUT suit : il n’y a pas que les lignes qui changent', async () => {
    const avec = await bulletin([JANVIER, REVISION])
    const sans = await PayrollService.buildPayrollSlip({
      employee: EMP, profile: PROFIL, settings: REGLAGES,
      enCheckData: { ...donnees([JANVIER, REVISION]), heuresComplementaires: { heures: 0, semainesPayables: [], recevable: { ok: true } } },
      periodStart: '2026-03-01', periodEnd: '2026-03-31', overtimeSettings: null,
    })
    expect(avec.grossSalary - sans.grossSalary).toBe(9200)
  })

  it('le bulletin garde le détail des tranches', async () => {
    const b = await bulletin([JANVIER, REVISION])
    expect(b.heures_complementaires.tranches).toHaveLength(2)
    expect(b.heures_complementaires.tranches[0].article).toBe('art. 66')
    expect(b.heures_complementaires.tranches[1].article).toBe('art. 12')
  })
})

describe('2. Un mois sous un seul taux ne change rien', () => {
  it('une seule ligne', async () => {
    const b = await bulletin([JANVIER])
    expect(lignesHC(b)).toHaveLength(1)
  })

  it('le montant est celui du round 192 : 8 h à 10 %', async () => {
    const b = await bulletin([JANVIER])
    expect(lignesHC(b)[0].amount).toBe(8800)
  })
})

describe('3. ⚠️ Sans historique, le comportement d’avant est intact', () => {
  it('une ligne, au taux connu, sur toute la période', async () => {
    const b = await bulletin(null)
    expect(lignesHC(b)).toHaveLength(1)
    expect(lignesHC(b)[0].amount).toBe(8800)
    expect(b.heures_complementaires.tranches).toHaveLength(0)
  })
})

describe('4. Une semaine non couverte par un taux n’est pas payée', () => {
  it('elle est comptée à part, et le reste est versé', async () => {
    const b = await bulletin([REVISION])
    //  Seules les semaines du 16 et du 23 sont couvertes par la révision.
    expect(lignesHC(b)).toHaveLength(1)
    expect(lignesHC(b)[0].amount).toBe(4800)
    expect(b.heures_complementaires.heures_non_versees).toBe(4)
    expect(b.heures_complementaires.semaines_non_versees.length).toBe(2)
  })
})
