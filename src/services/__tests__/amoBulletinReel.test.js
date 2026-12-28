/**
 * 🧪 L'AMO ENTRE DANS LE BULLETIN RÉEL — et ne touche pas à l'impôt
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Mesure du 24 octobre 2026 : `grep -rn amo src/services/payrollService.js`
 * ne renvoyait RIEN. L'AMO n'existait que dans le simulateur. Aucun bulletin
 * réel ne retenait un centime, alors que le décret 2025-672 la rend
 * obligatoire depuis sa signature. Exposé mesuré : 1 200 000 F d'amende
 * pour les 6 salariés d'EN-NOUS (art. 25, 200 000 F par salarié).
 *
 * LA DÉCISION QUI COÛTE DE L'ARGENT, ET QUI EST MESURÉE ICI
 * --------------------------------------------------------
 * Faire entrer l'AMO dans le brut coûterait, sur une prime de 16 000 F/an :
 *   - 48 F de CNSS salariale de plus (3,6 % de 1 333,33 F) ;
 *   - 2 000 F de base imposable en plus (à cause de l'arrondi au millier).
 * Ce n'est pas un détail d'arrondi : c'est de l'argent prélevé sur un salaire.
 *
 * DÉCISION RETENUE : l'AMO ne modifie NI le brut fiscal NI les cotisations
 * légales. Elle est retenue sur le NET, comme le dit l'art. 10 du décret
 * (« solde retenu à la source »). Aucune source ne permet d'affirmer qu'elle
 * entre dans l'assiette de l'ITS. Le test 4 verrouille ce choix : le jour où
 * quelqu'un voudra changer d'avis, il devra casser un test et lire pourquoi.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

import { supabase } from '../../lib/supabase'
import TaxationService from '../taxationService'

const SALARIE = {
  id: 'emp-bj-01',
  enterprise_id: 'ent-bj',
  first_name: 'BIYOKILA',
  last_name: 'Roger',
  marital_status: 'marie',
  dependents_count: 2,
}

const BRUT = 239673.74

/** Faux client Supabase. `amo` = null → aucune ligne dans employee_amo. */
function configurer({ amo = null, tauxRisques = 2 } = {}) {
  supabase.rpc.mockImplementation(async (name, { p_mois }) => name !== 'encheck_amo_pour_mois' ? { data: null, error: { message: 'non disponible dans ce test' } } : ({ data: amo && (!amo.date_effet || amo.date_effet.slice(0, 7) <= p_mois.slice(0, 7)) ? { etat: 'connue', version: amo } : { etat: 'inconnue', raison: amo?.date_effet ? `Historique inconnu avant ${amo.date_effet}` : 'aucune couverture AMO enregistrée : historique inconnu' }, error: null }))
  supabase.from.mockImplementation((table) => {
    const reponse = (data) => ({
      select: () => reponse(data),
      eq: () => reponse(data),
      order: () => reponse(data),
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
          redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
        },
        default_contributions: [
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
          },
        ],
        default_tax_brackets: [
          { bracket_order: 1, min_amount: 0, max_amount: 60000, rate: 0 },
          { bracket_order: 2, min_amount: 60001, max_amount: 150000, rate: 10 },
          { bracket_order: 3, min_amount: 150001, max_amount: 250000, rate: 15 },
          { bracket_order: 4, min_amount: 250001, max_amount: 500000, rate: 19 },
          { bracket_order: 5, min_amount: 500001, max_amount: null, rate: 30 },
        ],
      })
    }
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
    if (table === 'employee_amo') return reponse(amo)
    return reponse([])
  })
}

const AMO_16K = {
  prime_annuelle: 16000,
  part_employeur_pct: 80,
  nb_ayants_droit: 2,
  organisme: 'Assurance AMO',
  date_effet: '2026-10-29',
}

describe('AMO — la paie réelle la retient enfin', () => {
  beforeEach(() => supabase.from.mockReset())
  afterEach(() => vi.restoreAllMocks())

  /**
   * ⚠️ LA PÉRIODE DOIT ÊTRE COHÉRENTE AVEC LA DATE D'EFFET — et ne l'était pas.
   *
   *    `AMO_16K.date_effet = '2026-10-29'` (date de publication du décret),
   *    alors que ce helper payait AVRIL 2026. Ce cas est impossible dans la
   *    réalité : on ne peut pas être couvert avant la publication du texte.
   *
   *    Avant le filtre de date, ça passait sans qu'on le voie. Depuis que la
   *    date s'applique (24/10/2026), la paie d'avril ne retient plus rien —
   *    à juste titre. On paie donc une période POSTÉRIEURE à la police, et le
   *    test retrouve son objet : « la paie réelle retient enfin l'AMO ».
   */
  const bulletin = (opts, { moisDePaie = 11, periodeDebut = '2026-11-01' } = {}) => {
    configurer(opts)
    return TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie, periodeDebut },
    )
  }

  it('sélectionne la version du mois et signale une période inconnue', async () => {
    configurer({ amo: AMO_16K })
    supabase.rpc.mockImplementation(async (name, args) => {
      if (name !== 'encheck_amo_pour_mois') return { data: null, error: { message: 'non disponible' } }
      if (args.p_mois === '2026-01-01') return { data: { etat: 'inconnue', raison: 'Historique inconnu' }, error: null }
      return { data: { etat: 'connue', version: { ...AMO_16K, id: args.p_mois === '2026-11-01' ? 10 : 11, prime_annuelle: args.p_mois === '2026-11-01' ? 16000 : 24000 } }, error: null }
    })
    const calculer = periodeDebut => TaxationService.calculateDetailedPayslip('ent-bj', SALARIE, {}, BRUT, { periodeDebut })
    const ancien = await calculer('2026-11-01')
    const nouveau = await calculer('2027-01-01')
    const inconnu = await calculer('2026-01-01')
    expect(ancien.amo_version_id).toBe(10)
    expect(ancien.amo.part_salariale_mensuelle).toBe(267)
    expect(nouveau.amo_version_id).toBe(11)
    expect(nouveau.amo.part_salariale_mensuelle).toBe(400)
    expect(inconnu.amo_historique_inconnu).toBe(true)
    expect(inconnu.amo_raison).toMatch(/inconnu/i)
    expect(inconnu.amo).toBeNull()
  })

  // ── 1. LE CAS QUI COÛTE 1 200 000 F : AUCUNE COUVERTURE ENREGISTRÉE
  it('1. sans couverture, le bulletin n\'invente rien mais DIT pourquoi', async () => {
    const b = await bulletin({ amo: null })

    expect(b.amo).toBeNull()
    expect(b.amo_raison).toMatch(/aucune couverture AMO/i)
    // Aucune ligne AMO ajoutée aux cotisations.
    const codes = b.contributions.employee.map(c => c.code)
    expect(codes).not.toContain('AMO_SAL')
  })

  // ── 2. PRIME NULL : L'AMO EST DUE, SON MONTANT EST INCONNU
  it('2. prime inconnue : l\'obligation est dite, pas comblée par le tarif de référence', async () => {
    const b = await bulletin({ amo: { ...AMO_16K, prime_annuelle: null } })

    expect(b.amo).toBeNull() // ← surtout pas 16 000 F supposés
    expect(b.amo_raison).toMatch(/prime réelle inconnue/i)
    expect(b.amo_raison).toMatch(/due/i)
  })

  // ── 3. LA RÉPARTITION 80 / 20 DU DÉCRET
  it('3. prime de 16 000 F/an : 267 F salarié, 1 067 F employeur', async () => {
    const b = await bulletin({ amo: AMO_16K })

    expect(b.amo).not.toBeNull()
    expect(b.amo.mensuelle).toBe(1333.33)
    expect(b.amo.part_salariale_mensuelle).toBe(267)   // 20 %
    expect(b.amo.part_employeur_mensuelle).toBe(1067)  // 80 %
    // La somme des deux retombe sur la mensualité, à 1 F près d'arrondi.
    expect(b.amo.part_salariale_mensuelle + b.amo.part_employeur_mensuelle).toBe(1334)
    expect(b.amo_raison).toBeNull()
  })

  // ── 4. ⭐ LA DÉCISION FISCALE, VERROUILLÉE
  it('4. l\'AMO SORT DU NET sans toucher à la base imposable ni au barème', async () => {
    const sansAmo = await bulletin({ amo: null })
    supabase.from.mockReset()
    const avecAmo = await bulletin({ amo: AMO_16K })

    // ✅ Ce qui DOIT changer : le net, de la part salariale seulement.
    expect(sansAmo.netSalary - avecAmo.netSalary).toBe(267)

    // ✅ Ce qui NE DOIT PAS changer : tout le calcul fiscal.
    //    Si quelqu'un fait entrer l'AMO dans le brut, ces quatre lignes tombent.
    expect(avecAmo.taxableIncome).toBe(sansAmo.taxableIncome)
    expect(avecAmo.tax.totalTax).toBe(sansAmo.tax.totalTax)
    expect(avecAmo.contributions.totalEmployee).toBe(sansAmo.contributions.totalEmployee + 267)
    // La CNSS salariale est IDENTIQUE : l'AMO n'est pas dans son assiette.
    const cnssSans = sansAmo.contributions.employee.find(c => c.code === 'CNSS')
    const cnssAvec = avecAmo.contributions.employee.find(c => c.code === 'CNSS')
    expect(cnssAvec.amount).toBe(cnssSans.amount)
  })

  // ── 5. LE COÛT EMPLOYEUR PORTE LA PART PATRONALE
  it('5. le coût employeur augmente de la part patronale, pas plus', async () => {
    const sansAmo = await bulletin({ amo: null })
    supabase.from.mockReset()
    const avecAmo = await bulletin({ amo: AMO_16K })

    expect(avecAmo.coutEmployeur - sansAmo.coutEmployeur).toBe(1067)
    // Et la ventilation range l'AMO dans son propre poste.
    expect(avecAmo.ventilation.amo).toBe(1067)
  })

  // ── 6. LE PLANCHER DE 80 % EST RESPECTÉ, MÊME À 100 %
  it('6. à 100 % employeur, le salarié ne paie rien et le patronal double', async () => {
    const b = await bulletin({ amo: { ...AMO_16K, part_employeur_pct: 100 } })

    expect(b.amo.part_salariale_mensuelle).toBe(0)
    expect(b.amo.part_employeur_mensuelle).toBe(1333)
    const codes = b.contributions.employee.map(c => c.code)
    expect(codes).not.toContain('AMO_SAL')
    expect(b.ventilation.amo).toBe(1333)
  })

  // ── 7. CONTRÔLE : LA SOMME DU BULLETIN RESTE COHÉRENTE
  it('7. brut − retenues = net, même avec l\'AMO', async () => {
    const b = await bulletin({ amo: AMO_16K })

    expect(b.netSalary).toBe(Math.round(BRUT - b.contributions.totalEmployee - b.tax.totalTax))
    expect(b.totalDeductions).toBe(b.contributions.totalEmployee + b.tax.totalTax)
  })

  // ── 8. UNE TABLE ILLISIBLE NE CASSE PAS UN BULLETIN
  it('8. une lecture AMO en erreur ne fait pas tomber le bulletin', async () => {
    configurer({ amo: null })
    // On force une erreur sur employee_amo seulement.
    const vrai = supabase.from.getMockImplementation()
    supabase.from.mockImplementation((table) => {
      if (table === 'employee_amo') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: new Error('permission denied') }),
            }),
          }),
        }
      }
      return vrai(table)
    })

    const b = await TaxationService.calculateDetailedPayslip(
      'ent-bj', SALARIE, { salary_type: 'monthly' }, BRUT, { moisDePaie: 4 },
    )

    expect(b.netSalary).toBeGreaterThan(0)      // le bulletin sort
    expect(b.amo).toBeNull()
    expect(b.amo_raison).toMatch(/illisible/i)  // et le dit
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// CE QUE LE SALARIÉ REÇOIT VRAIMENT : la remontée jusqu'au bulletin
// ═══════════════════════════════════════════════════════════════════════════
// Les tests précédents portent sur `TaxationService`. Celui-ci vérifie que
// `PayrollService.buildPayrollSlip` -- le producteur du document remis --
// ne reperd pas l'information en chemin.
describe('bulletin remis — la ventilation et le coût survivent au transport', () => {
  it('9. la ventilation et le coût réel atteignent le bulletin final', async () => {
    const PayrollService = (await import('../payrollService')).default

    configurer({ amo: AMO_16K, tauxRisques: 2 })

    const bulletin = await PayrollService.buildPayrollSlip({
      employee: SALARIE,
      profile: { salary_type: 'monthly', base_salary: BRUT },
      settings: {},
      enCheckData: {},
      // ⚠️ Novembre, pas avril : la police prend effet le 29/10/2026. Payer
      //    avril avec une police d'octobre testait un cas impossible, et le
      //    test ne mesurait donc plus « l'AMO arrive au bulletin » mais
      //    « une période antérieure à la police ne retient rien ».
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    })

    // La ventilation traverse.
    expect(bulletin.ventilation).toBeTruthy()
    expect(bulletin.ventilation.risques).toBe(4793)
    expect(bulletin.ventilation.amo).toBe(1067)
    expect(bulletin.taux_risques_renseigne).toBe(true)

    // Le coût employeur inclut les risques : 239 674 + 36 910 + 4 793 + 1 067
    expect(bulletin.employerCost).toBe(239674 + 36910 + 4793 + 1067)

    // Les lignes AMO figurent bien dans les retenues du salarié.
    const codes = bulletin.deductions.map(d => d.code)
    expect(codes).toContain('AMO_SAL')
    expect(bulletin.amo.part_salariale_mensuelle).toBe(267)
  })

  // ── 10. LA CONTRE-ÉPREUVE : la même police, payée AVANT son effet ──────
  //    Sans ce test, « la date est appliquée » resterait une intention. Il
  //    vérifie le document REMIS au salarié, pas seulement le service.
  it('10. une paie antérieure à la police ne retient RIEN sur le bulletin remis', async () => {
    const PayrollService = (await import('../payrollService')).default

    configurer({ amo: AMO_16K, tauxRisques: 2 })  // police au 29/10/2026

    const bulletin = await PayrollService.buildPayrollSlip({
      employee: SALARIE,
      profile: { salary_type: 'monthly', base_salary: BRUT },
      settings: {},
      enCheckData: {},
      periodStart: '2026-04-01',   // AVANT la police
      periodEnd: '2026-04-30',
    })

    // Aucune ligne AMO sur le document.
    const lignes = [
      ...(bulletin.contributions?.employee || []),
      ...(bulletin.contributions?.employer || []),
    ]
    expect(lignes.some(l => l?.is_amo)).toBe(false)
    // Et la ventilation ne porte pas de part AMO.
    expect(bulletin.ventilation?.amo || 0).toBe(0)
  })
})
