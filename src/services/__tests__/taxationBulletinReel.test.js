/**
 * 🧪 LA PAIE RÉELLE VOIT LE TROU — et ne change pas un franc versé
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le 24 octobre 2026, deux mesures ont établi un écart entre l'outil de
 * contrôle et le document officiel :
 *
 *   1. `calculateDetailedPayslip` — la fonction qui produit les VRAIS
 *      bulletins — n'avait AUCUN test (`grep` dans les tests → 0 résultat).
 *   2. Elle ne lisait nulle part le taux de risques professionnels, et
 *      n'exposait aucune ventilation : le trou était invisible.
 *
 * Ce fichier corrige les deux. Il ne teste pas « que ça marche » : il teste
 * que **rien de ce qui est versé à un salarié ne change**, et que ce qui est
 * ajouté ne peut pas se tromper en silence.
 *
 * LA CONTRE-ÉPREUVE
 * -----------------
 * Si l'on retirait la ventilation de `calculateDetailedPayslip`, les tests
 * 1 à 4 tombent. Si l'on faisait entrer la ventilation dans le calcul du net,
 * le test 2 tombe. Les deux sens sont donc couverts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

import TaxationService from '../taxationService'
import { supabase } from '../../lib/supabase'

/** Construit un faux client Supabase qui répond à getEnterprisePayrollConfig. */
function configurerSupabase({ tauxRisques = null, contributions = null, amo = null } = {}) {
  supabase.rpc.mockImplementation(async (name, { p_mois }) => name !== 'encheck_amo_pour_mois' ? { data: null, error: { message: 'non disponible dans ce test' } } : ({ data: amo && (!amo.date_effet || amo.date_effet.slice(0, 7) <= p_mois.slice(0, 7)) ? { etat: 'connue', version: amo } : { etat: 'inconnue', raison: amo?.date_effet ? `Historique inconnu avant ${amo.date_effet}` : 'aucune couverture AMO enregistrée : historique inconnu' }, error: null }))
  const contribs = contributions ?? [
    {
      contribution_code: 'CNSS',
      contribution_name: 'Caisse nationale de sécurité sociale',
      contribution_type: 'social',
      paid_by: 'both',
      calculation_method: 'percentage',
      rate_employee: 3.6,
      rate_employer: 15.4,
      calculation_base: 'gross_salary',
      is_mandatory: true,
      is_active: true,
    },
  ]

  supabase.from.mockImplementation((table) => {
    const reponse = (data, single = false) => ({
      select: () => reponse(data, single),
      eq: () => reponse(data, single),
      order: () => reponse(data, single),
      single: () => Promise.resolve({ data, error: null }),
      maybeSingle: () => Promise.resolve({ data, error: null }),
      then: (r) => Promise.resolve({ data, error: null }).then(r),
    })

    if (table === 'enterprises') {
      return reponse({ id: 'ent-bj', country_code: 'BJ', currency: 'XOF' })
    }
    if (table === 'countries_payroll_config') {
      return reponse({
        country_code: 'BJ',
        currency: 'XOF',
        calculation_rules: {
          arrondi_base_multiple: 1000,
          arrondi_impot_multiple: 10,
          abattement_type: 'none',
          charges_deductibles: [],
          // Config réelle d'EN-NOUS en base (vérifiée le 24/10/2026).
          redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
        },
        default_contributions: contribs,
        default_tax_brackets: [
          { bracket_order: 1, min_amount: 0, max_amount: 60000, rate: 0 },
          { bracket_order: 2, min_amount: 60001, max_amount: 150000, rate: 10 },
          { bracket_order: 3, min_amount: 150001, max_amount: 250000, rate: 15 },
          { bracket_order: 4, min_amount: 250001, max_amount: 500000, rate: 19 },
          { bracket_order: 5, min_amount: 500001, max_amount: null, rate: 30 },
        ],
      })
    }
    if (table === 'employee_amo') return reponse(amo)
    if (table === 'enterprise_payroll_contributions') return reponse([])
    if (table === 'enterprise_tax_brackets') return reponse([])
    if (table === 'payroll_settings') {
      return reponse({
        custom_tax_rules: null,
        taux_risques_professionnels: tauxRisques,
        taux_risques_piece: null,
        taux_risques_le: null,
      })
    }
    return reponse([])
  })
}

const SALARIE = {
  id: 'emp-bj-01',
  enterprise_id: 'ent-bj',
  first_name: 'BIYOKILA',
  last_name: 'Roger',
  marital_status: 'marie',
  dependents_count: 2,
}

const BRUT = 239673.74

describe('calculateDetailedPayslip — le vrai bulletin voit le trou du taux de risques', () => {
  beforeEach(() => {
    supabase.from.mockReset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ── 1. LE TAUX EST LU DANS LA BASE, PAS SUPPOSÉ
  it('1. lit le taux de risques dans payroll_settings et l\'expose', async () => {
    configurerSupabase({ tauxRisques: 2 })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    expect(b.config.tauxRisques).toBe(2)
    expect(b.taux_risques_renseigne).toBe(true)
    expect(b.ventilation).toBeDefined()
    expect(b.ventilation.risques).toBe(4793) // 2 % de 239 673,74
  })

  // ── 2. ⭐ LA GARANTIE CENTRALE : AUCUN MONTANT VERSÉ NE CHANGE
  it('2. la ventilation NE TOUCHE PAS au net, aux retenues, ni aux cotisations', async () => {
    configurerSupabase({ tauxRisques: null })
    const sansTaux = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    supabase.from.mockReset()
    configurerSupabase({ tauxRisques: 4 })
    const avecTaux = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    // Le taux de risques est PATRONAL : il ne doit RIEN changer côté salarié.
    expect(avecTaux.netSalary).toBe(sansTaux.netSalary)
    expect(avecTaux.totalDeductions).toBe(sansTaux.totalDeductions)
    expect(avecTaux.contributions.totalEmployee).toBe(sansTaux.contributions.totalEmployee)
    expect(avecTaux.tax.totalTax).toBe(sansTaux.tax.totalTax)
    expect(avecTaux.taxableIncome).toBe(sansTaux.taxableIncome)

    // Et pourtant, côté employeur, la différence est chiffrée.
    expect(avecTaux.ventilation.risques).toBe(9587)  // 4 %
    expect(sansTaux.ventilation.risques).toBe(0)
    expect(avecTaux.coutEmployeur).toBeGreaterThan(sansTaux.coutEmployeur)
    expect(avecTaux.coutEmployeur - sansTaux.coutEmployeur).toBe(9587)
  })

  // ── 3. LE TROU EST SIGNALÉ QUAND LE TAUX MANQUE
  it('3. sans taux, le bulletin DIT que le trou existe au lieu d\'afficher 0', async () => {
    configurerSupabase({ tauxRisques: null })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    expect(b.taux_risques_renseigne).toBe(false)
    expect(b.ventilation.risquesNonRenseigne).toBe(true)
    expect(b.ventilation.risques).toBe(0) // ← toujours pas d'invention
  })

  // ── 4. LE COÛT EMPLOYEUR RESTE COHÉRENT AVEC LES POSTES
  it('4. le coût employeur égale brut + patronal + risques absents du moteur', async () => {
    configurerSupabase({ tauxRisques: 2 })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    const attendu = Math.round(
      BRUT + b.contributions.totalEmployer + b.ventilation.risquesSansCotisation,
    )
    expect(b.coutEmployeur).toBe(attendu)
    // 239 674 + 36 910 + 4 793
    expect(b.coutEmployeur).toBe(281377)
  })

  // ── 5. NON-RÉGRESSION : LE CALCUL FISCAL EXISTANT EST INTACT
  it('5. le calcul fiscal ne bouge pas : base, impôt et net sont ceux du moteur', async () => {
    configurerSupabase({ tauxRisques: 2 })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    // Base arrondie au millier inférieur (CGI art. 514 §4) : 239 673,74 → 239 000
    expect(b.taxableIncome).toBe(239000)
    // CNSS salariale : 3,6 % de 239 673,74
    expect(b.contributions.totalEmployee).toBe(8628)
    // Net = brut - CNSS salariale - impôt total (avril : pas d'ORTB)
    expect(b.netSalary).toBe(Math.round(BRUT - 8628 - b.tax.totalTax))
  })

  // ── 6. LE MOIS RESTE TRANSMIS (l'ORTB de mars)
  it('6. le mois de paie est toujours transmis : l\'ORTB de mars sort bien', async () => {
    configurerSupabase({ tauxRisques: 2 })

    const avril = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )
    const mars = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 3 },
    )

    // ⚠️ La clé n'existe QUE si la redevance est due : le moteur fait
    //    `...(redevance > 0 ? { redevance_fixe: redevance } : {})`.
    //    En avril elle est donc ABSENTE, pas à zéro.
    expect(avril.tax.redevance_fixe).toBeUndefined()
    expect(mars.tax.redevance_fixe).toBe(1000)
    // La redevance est comprise dans totalTax : le net de mars est plus bas.
    expect(mars.netSalary).toBe(avril.netSalary - 1000)
  })

  // ═══════════════════════════════════════════════════════════════════════
  // 7 à 10 — LA DATE D'EFFET DE L'AMO (chantier du 24/10/2026)
  //
  //   AVANT : `date_effet` était saisie, affichée… et ignorée. Une police
  //   prenant effet en janvier 2027 était retenue sur la paie de novembre
  //   2026. Le salarié payait une assurance qui n'existait pas encore.
  //
  //   Ces quatre tests couvrent les deux sens : ce qui doit être retenu,
  //   et ce qui ne doit pas l'être. Un seul sens testé ne prouve rien.
  // ═══════════════════════════════════════════════════════════════════════

  const AMO_16K = { prime_annuelle: '16000.00', part_employeur_pct: '80.00', date_effet: null }

  it("7. sans date d'effet, la retenue a lieu — comme avant", async () => {
    configurerSupabase({ tauxRisques: 2, amo: AMO_16K })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT,
      { moisDePaie: 11, periodeDebut: '2026-11-01' },
    )

    expect(b.amo).not.toBeNull()
    expect(b.amo.part_salariale_mensuelle).toBe(267)
    expect(b.amo_date_effet.appliquee).toBe(true)
  })

  it("8. une police de janvier 2027 n'est PAS retenue sur la paie de novembre 2026", async () => {
    configurerSupabase({ tauxRisques: 2, amo: { ...AMO_16K, date_effet: '2027-01-01' } })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT,
      { moisDePaie: 11, periodeDebut: '2026-11-01' },
    )

    // Aucune cotisation AMO, ni côté salarié ni côté employeur.
    expect(b.amo).toBeNull()
    expect(b.contributions.employee.some(c => c.is_amo)).toBe(false)
    expect(b.contributions.employer.some(c => c.is_amo)).toBe(false)
    // Et le bulletin DIT pourquoi — pas un zéro muet.
    expect(b.amo_raison).toMatch(/2027-01/)
    expect(b.amo_historique_inconnu).toBe(true)
  })

  it('9. la même police est bien retenue sur la paie de janvier 2027', async () => {
    configurerSupabase({ tauxRisques: 2, amo: { ...AMO_16K, date_effet: '2027-01-01' } })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT,
      { moisDePaie: 1, periodeDebut: '2027-01-31' },
    )

    expect(b.amo.part_salariale_mensuelle).toBe(267)
    expect(b.amo_date_effet.appliquee).toBe(true)
  })

  it("10. la date ne change QUE l'AMO : le reste du bulletin est identique", async () => {
    configurerSupabase({ tauxRisques: 2, amo: { ...AMO_16K, date_effet: '2027-01-01' } })
    const future = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT,
      { moisDePaie: 11, periodeDebut: '2026-11-01' },
    )

    supabase.from.mockReset()
    configurerSupabase({ tauxRisques: 2, amo: null })
    const aucune = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT,
      { moisDePaie: 11, periodeDebut: '2026-11-01' },
    )

    // Une couverture future doit produire EXACTEMENT le bulletin d'un salarié
    // sans couverture — ni plus, ni moins. C'est la contre-épreuve : si une
    // trace de l'AMO fuyait dans le net ou la ventilation, ce test tombe.
    expect(future.netSalary).toBe(aucune.netSalary)
    expect(future.totalDeductions).toBe(aucune.totalDeductions)
    expect(future.tax.totalTax).toBe(aucune.tax.totalTax)
    expect(future.coutEmployeur).toBe(aucune.coutEmployeur)
  })
})
