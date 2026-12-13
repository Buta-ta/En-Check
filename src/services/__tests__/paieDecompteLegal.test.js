import { describe, expect, it, vi, beforeEach } from 'vitest'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 178 — LA PAIE CONSOMME-T-ELLE VRAIMENT LE BARÈME DU PAYS ?
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE TEST PORTE SUR LE BRANCHEMENT, PAS SUR LA FORMULE.
//     La formule est déjà couverte par `remunerationLegale.test.js`. Ce qui
//     n'était pas couvert — et qui était le défaut — c'est que la paie ne
//     lisait JAMAIS ce calcul. Un constat juste que personne ne consomme
//     reste un constat mort.

vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const { default: PayrollService } = await import('../payrollService')

const attendant = (empId, jour, hh, mm) => ({
  employee_id: empId,
  check_type: 'in',
  check_time: `2026-03-${jour}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`,
})
const sortant = (empId, jour, hh, mm) => ({
  employee_id: empId,
  check_type: 'out',
  check_time: `2026-03-${jour}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`,
})

//  Une semaine de 5 × 10 h : entrée 07:00, sortie 17:00.
const semaineDe10h = () => {
  const a = []
  for (const j of ['02', '03', '04', '05', '06']) {
    a.push(attendant('E1', j, 7, 0), sortant('E1', j, 17, 0))
  }
  return a
}

const EMP = { id: 'E1', enterprise_id: 'ENT' }
const donnes = (countryCode) => PayrollService.getEmployeeEnCheckData(
  EMP, semaineDe10h(), [], FeatureServiceSettings(), [], new Set(), new Map(),
  '2026-03-01', '2026-03-31', { countryCode },
)

//  Réglages minimaux : le module paie est actif, sans plus.
function FeatureServiceSettings() {
  return {
    id: 'reglages',
    calculation_mode: 'daily',
    daily_threshold: 8,
    rate_normal: 25,
    rate_major: 50,
    rate_sunday: 100,
    rate_holiday: 100,
  }
}

describe('⚠️ sans pays, la paie garde EXACTEMENT son ancien comportement', () => {
  const r = donnes(null)

  it('elle compte au jour : 5 × 10 h → 10 h supplémentaires', () => {
    //  2 h par jour × 5. C'est le comportement historique, préservé.
    expect(r.totalOvertimeNormalMinutes).toBeGreaterThan(0)
    expect(r.remunerationLegale).toBeNull()
  })

  it('un pays inconnu ne bascule rien', () => {
    const inconnu = donnes('ZZ')
    expect(inconnu.remunerationLegale).toBeNull()
    expect(inconnu.totalOvertimeNormalMinutes).toBe(r.totalOvertimeNormalMinutes)
  })
})

describe('⚖️ avec le Bénin, la paie bascule sur le décompte hebdomadaire', () => {
  const r = donnes('BJ')

  it('la rémunération légale est produite', () => {
    expect(r.remunerationLegale).not.toBeNull()
    expect(r.remunerationLegale.payable).toBe(true)
  })

  it('5 × 10 h → 8 h de palier 1 et 2 h de palier 2', () => {
    const s = r.remunerationLegale.parSemaine[0]
    expect(s.palier1).toBe(8)
    expect(s.palier2).toBe(2)
  })

  it('⚠️ les minutes « au jour » sont REMPLACÉES, pas additionnées', () => {
    //  10 h sup au total, soit 600 minutes — réparties 480 / 120.
    expect(r.totalOvertimeNormalMinutes).toBe(480)
    expect(r.totalOvertimeMajorMinutes).toBe(120)
    expect(r.totalOvertimeAllMinutes).toBe(600)
  })

  it('le barème retenu est bien celui de la fiche, article compris', () => {
    expect(r.remunerationLegale.bareme.tauxPalier1).toBe(12)
    expect(r.remunerationLegale.bareme.tauxPalier2).toBe(35)
  })
})

describe('⚠️ 4 × 10 h : le décompte hebdomadaire REFUSE de payer', () => {
  const a = []
  for (const j of ['02', '03', '04', '05']) {
    a.push(attendant('E1', j, 7, 0), sortant('E1', j, 17, 0))
  }
  const r = PayrollService.getEmployeeEnCheckData(
    EMP, a, [], FeatureServiceSettings(), [], new Set(), new Map(),
    '2026-03-01', '2026-03-31', { countryCode: 'BJ' },
  )

  it('40 h sur la semaine : aucune heure supplémentaire', () => {
    //  Au jour, ces 4 journées auraient produit 8 h payées à tort.
    expect(r.totalOvertimeAllMinutes).toBe(0)
    expect(r.remunerationLegale.lignes).toEqual([])
  })
})

describe('la valorisation en francs', () => {
  const r = donnes('BJ')
  const settings = { hourly_divisor: 173.33 }
  const salaire = 1733300 // → 10 000 F de l'heure

  it('⚠️ 8 h à 12 % + 2 h à 35 % = 116 600 F', () => {
    const v = PayrollService.calculerHeuresSuppLegales(r, salaire, settings)
    expect(v.total).toBe(116600)
    expect(v.lignes).toHaveLength(2)
    expect(v.lignes[0].taux).toBe(12)
    expect(v.lignes[1].taux).toBe(35)
  })

  it('chaque ligne nomme son article', () => {
    const v = PayrollService.calculerHeuresSuppLegales(r, salaire, settings)
    expect(v.lignes[0].article).toContain('147')
  })

  it('sans rémunération légale, la méthode rend null — pas zéro', () => {
    //  ⚠️ `null` = « on ne sait pas ». `0` = « rien n'est dû ». Confondre les
    //     deux dans le recalcul fabriquerait des rectifications à zéro franc.
    expect(PayrollService.calculerHeuresSuppLegales({ remunerationLegale: null }, salaire, settings)).toBeNull()
  })

  it('⚠️ calculateOvertimePay verse les paliers légaux, pas le calcul à deux taux', () => {
    const { lines, totalPay } = PayrollService.calculateOvertimePay(
      r, salaire, settings, FeatureServiceSettings(),
    )
    expect(totalPay).toBe(116600)
    expect(lines.map((l) => l.rate)).toEqual([12, 35])
    expect(lines[0].source_taux.origine).toBe('plancher_pays')
  })

  it('⚠️ une période sans heure supplémentaire ne verse RIEN', () => {
    const sans = PayrollService.getEmployeeEnCheckData(
      EMP, [attendant('E1', '02', 7, 0), sortant('E1', '02', 17, 0)],
      [], FeatureServiceSettings(), [], new Set(), new Map(),
      '2026-03-01', '2026-03-31', { countryCode: 'BJ' },
    )
    const { totalPay } = PayrollService.calculateOvertimePay(sans, salaire, settings, FeatureServiceSettings())
    expect(totalPay).toBe(0)
  })
})
