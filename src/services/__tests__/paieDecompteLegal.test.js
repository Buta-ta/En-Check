import { describe, expect, it, vi } from 'vitest'
import { preparerVentilationHeures } from '../../lib/ventilationCorrectionHeures'
import { appliquerCorrectionHeuresLegales, appliquerCorrectionsTemps, correctionsTempsHistoriques } from '../../lib/variablesPaieTemps'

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
const { default: TaxationService } = await import('../taxationService')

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

  it('prépare une ventilation sur les semaines et le barème réellement calculés, sans modifier les pointages', () => {
    const proposition = preparerVentilationHeures({ remunerationLegale: r.remunerationLegale, lignes: [{ lundi: '2026-03-02', palier: 'palier2', action: 'ajustement', base: 120, minutes: -60, motif: 'Écart vérifié' }] })
    expect(proposition.apercu[0]).toMatchObject({ avant: 120, apres: 60, taux: 35 })
    expect(r.totalOvertimeMajorMinutes).toBe(120)
    expect(r.remunerationLegale.parSemaine[0].palier2).toBe(2)
  })
  it('raccorde une correction de palier ordinaire à la paie sans changer les pointages', async () => {
    vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [], totalEmployee: 0, totalEmployer: 0 }, tax: { totalTax: 0, details: [] } })
    const args = { employee: EMP, profile: { salary_type: 'monthly', base_salary: 1733300 }, settings: { include_overtime_in_payroll: true, hourly_divisor: 173.33 }, enCheckData: r, periodStart: '2026-03-01', periodEnd: '2026-03-31' }
    const correction = { type: 'heures_supplementaires', lignes: [{ lundi: '2026-03-02', palier: 'palier2', action: 'ajustement', base: 120, minutes: -60, motif: 'Écart vérifié' }] }
    try {
      const normal = await PayrollService.buildPayrollSlip(args)
      const rectifie = await PayrollService.buildPayrollSlip({ ...args, correctionsTemps: [correction] })
      const montant = slip => slip.earnings.filter(l => l.code.startsWith('overtime_legal_')).reduce((n, l) => n + l.amount, 0)
      expect(montant(normal)).toBe(116600)
      expect(montant(rectifie)).toBe(103100)
      expect(rectifie.sources.encheck.correctionsTemps[0]).toMatchObject({ palier: 'palier2', avant: 120, apres: 60, taux: 35 })
      expect(r.totalOvertimeMajorMinutes).toBe(120)
    } finally { vi.restoreAllMocks() }
  })
  it('refuse les semaines à cheval et relit uniquement la correction photographiée', () => {
    const ligne = { lundi: '2026-03-02', palier: 'palier2', action: 'ajustement', base: 120, minutes: -60, motif: 'Écart vérifié', provenance: { id:'c1', lotId:'l1', auteur:'a1', source:'feuille.xlsx' } }
    expect(() => appliquerCorrectionHeuresLegales(r, [ligne], { periodStart: '2026-03-04', periodEnd: '2026-03-31' })).toThrow(/cheval/)
    const corrige = appliquerCorrectionHeuresLegales(r, [ligne], { periodStart: '2026-03-01', periodEnd: '2026-03-31' })
    const historiques = correctionsTempsHistoriques({ details: { sources: { encheck: corrige } } })
    expect(historiques[0].lignes[0]).toMatchObject({ base: 120, minutes: -60, tauxHistorique: 35, provenance: { id:'c1', lotId:'l1', auteur:'a1', source:'feuille.xlsx' } })
    const repris = appliquerCorrectionHeuresLegales(r, historiques[0].lignes, { periodStart: '2026-03-01', periodEnd: '2026-03-31' })
    expect(repris.totalOvertimeAllMinutes).toBe(540)
    expect(repris.remunerationLegale.parSemaine[0]).toMatchObject({ palier1: 8, palier2: 1, heuresSupp: 9 })
    expect(repris.heuresSupplementairesAvantCorrection.parSemaine[0]).toMatchObject({ palier2: 2, heuresSupp: 10 })
    const tauxChange = { ...r, remunerationLegale: { ...r.remunerationLegale, bareme: { ...r.remunerationLegale.bareme, tauxPalier2: 40 } } }
    expect(() => appliquerCorrectionHeuresLegales(tauxChange, historiques[0].lignes, { periodStart: '2026-03-01', periodEnd: '2026-03-31' })).toThrow(/barème historique/)
    expect(correctionsTempsHistoriques({ details: {} })).toEqual([])
  })
  it('traite ensemble absence et heures et photographie les deux pour la rectification', () => {
    const corrections = [
      { type: 'absence', action: 'remplacement', base: 0, quantite: 1, motif: 'Absence vérifiée' },
      { type: 'heures_supplementaires', lignes: [{ lundi: '2026-03-02', palier: 'palier2', action: 'ajustement', base: 120, minutes: -60, motif: 'Heures vérifiées' }] },
    ]
    const options = { salaryType:'monthly', deductAbsence:true, includeOvertime:true, periodStart:'2026-03-01', periodEnd:'2026-03-31' }
    const resultat = appliquerCorrectionsTemps(r, corrections, options)
    expect(resultat).toMatchObject({ absencesDays: 1, totalOvertimeAllMinutes: 540 })
    expect(resultat.correctionsTemps.map(c => c.type)).toEqual(['absence','heures_supplementaires'])
    const historiques = correctionsTempsHistoriques({ details:{ sources:{ encheck:resultat } } })
    expect(appliquerCorrectionsTemps(r, historiques, options)).toMatchObject({ absencesDays:1, totalOvertimeAllMinutes:540 })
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

describe('dimanches et fériés dans la paie mensuelle à décompte hebdomadaire', () => {
  const salaire = 1733300 // 10 000 par heure
  const options = FeatureServiceSettings()
  const paire = (jour) => [attendant('E1', jour, 7, 0), sortant('E1', jour, 9, 0)]
  const construire = (badges, feries = new Set()) => PayrollService.getEmployeeEnCheckData(
    EMP, badges, [], options, [], feries, new Map(), '2026-03-01', '2026-03-31', { countryCode: 'BJ' },
  )
  const montant = data => PayrollService.calculateOvertimePay(data, salaire, { hourly_divisor: 173.33 }, options, 'BJ')

  it('valorise un dimanche même sans dépassement ordinaire', () => {
    const data = construire(paire('01'))
    expect(data).toMatchObject({ totalOvertimeAllMinutes: 0, sundayMinutes: 120, holidayMinutes: 0, remunerationLegale: { payable: true } })
    expect(montant(data)).toMatchObject({ totalPay: 40000, lines: [{ code: 'overtime_sunday', hours: 2, rate: 100, amount: 40000 }] })
  })
  it('classe un dimanche férié une seule fois, dans les fériés', () => {
    const data = construire(paire('01'), new Set(['2026-03-01']))
    expect(data).toMatchObject({ sundayMinutes: 0, holidayMinutes: 120 })
    expect(montant(data)).toMatchObject({ totalPay: 40000, lines: [{ code: 'overtime_holiday', hours: 2, amount: 40000 }] })
  })
  it('additionne les paliers ordinaires et le dimanche sans réintroduire le journalier', () => {
    const data = construire([...semaineDe10h(), ...paire('08')])
    const r = montant(data)
    expect(r.lines.map(l => l.code)).toEqual(['overtime_legal_palier1', 'overtime_legal_palier2', 'overtime_sunday'])
    expect(r.totalPay).toBe(116600 + 40000)
  })
  it('inscrit la ligne et son montant dans le bulletin, sauf si la paie des heures est désactivée', async () => {
    vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({
      contributions: { employee: [], employer: [], totalEmployee: 0, totalEmployer: 0 },
      tax: { totalTax: 0, details: [], impot_a_verifier: false },
      fiscal_parts: 1, parts_non_renseignees: false, impot_a_verifier: false, config: { countryCode: 'BJ', currency: 'XOF' },
    })
    try {
      const data = construire(paire('01'))
      const args = { employee: EMP, profile: { salary_type: 'monthly', base_salary: salaire },
        settings: { include_overtime_in_payroll: true, hourly_divisor: 173.33 }, enCheckData: data,
        periodStart: '2026-03-01', periodEnd: '2026-03-31', overtimeSettings: options }
      const avec = await PayrollService.buildPayrollSlip(args)
      const sans = await PayrollService.buildPayrollSlip({ ...args, settings: { ...args.settings, include_overtime_in_payroll: false } })
      expect(avec.earnings.filter(l => l.code === 'overtime_sunday')).toMatchObject([{ amount: 40000 }])
      expect(avec.grossSalary - sans.grossSalary).toBe(40000)
      expect(sans.earnings.some(l => l.code === 'overtime_sunday')).toBe(false)
    } finally {
      vi.restoreAllMocks()
    }
  })
})
