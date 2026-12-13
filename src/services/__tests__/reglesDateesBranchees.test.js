// ═══════════════════════════════════════════════════════════════════════════
// 📅 LES RÈGLES DATÉES, ENFIN BRANCHÉES — et la preuve que ça ne casse rien
//
// DÉFAUT MESURÉ LE 10/12/2026
// ───────────────────────────────────────────────────────────────────────────
// `getEnterprisePayrollConfig` lisait `countries_payroll_config`, c'est-à-dire
// LA LIGNE ACTUELLE. Un bulletin de mars recalculé en décembre appliquait donc
// les règles de décembre. Rien ne le signalait.
//
// MESURE QUI AUTORISE LE BRANCHEMENT
// ───────────────────────────────────────────────────────────────────────────
// En base, pour les 22 pays actifs :
//     encheck_config_pays_a_la_date(pays, current_date)
//     ≡ countries_payroll_config   (tranches, cotisations, règles — 22/22)
// Brancher la résolution est donc neutre aujourd'hui. C'est la condition sans
// laquelle le geste serait un pari.
//
// CE QUE CES TESTS VERROUILLENT
//   ① SANS DATE, ON NE RÉSOUT PAS. Le simulateur n'a pas de période : lui
//      appliquer une date inventée serait pire que lire la config du jour.
//   ② AVEC DATE, LA VERSION DATÉE GAGNE. C'est tout l'objet du branchement :
//      une version ajoutée demain doit changer le calcul d'un bulletin daté,
//      sans toucher aux autres.
//   ③ ZÉRO LIGNE N'EST PAS « LA CONFIG DU JOUR ». On rend `resolue: false`
//      AVEC son motif, jamais un repli silencieux.
//   ④ UNE BASE SANS LA FONCTION NE CASSE PAS UNE PAIE. On le dit, on continue.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() => vi.fn())

vi.mock('../../lib/supabase', () => ({
  supabase: { from: (...a) => from(...a), rpc: (...a) => rpc(...a) },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

const { default: TaxationService } = await import('../taxationService')

//  Le faux client Supabase rend une entreprise béninoise et une config pays
//  « du jour » dont les tranches sont volontairement DIFFÉRENTES de la
//  version datée : c'est ce qui permet de voir laquelle a servi.
const ENTREPRISE = { id: 'ent-1', country_code: 'BJ', currency: 'XOF', name: 'EN-NOUS' }

const CONFIG_DU_JOUR = {
  country_code: 'BJ', is_active: true, currency: 'XOF',
  default_tax_brackets: [{ bracket_order: 1, tax_rate: 99, min_amount: 0, max_amount: null }],
  default_contributions: [{ contribution_code: 'DU_JOUR', rate_employee: 9, rate_employer: 0 }],
  calculation_rules: { abattement_type: 'none', charges_deductibles: [] },
}

const VERSION_DATEE = {
  version: '1.0', effective_date: '1970-01-01', currency: 'XOF', source: 'decret', regle_id: 'r1',
  tax_brackets: [{ bracket_order: 1, tax_rate: 10, min_amount: 0, max_amount: 150000 }],
  contributions: [{ contribution_code: 'VERSION', rate_employee: 3.6, rate_employer: 15.4 }],
  calculation_rules: { abattement_type: 'none', charges_deductibles: [], arrondi_base_multiple: 1000 },
}

const chaine = (data) => {
  const reponse = {
    select: () => reponse,
    eq: () => reponse,
    order: () => reponse,
    single: () => Promise.resolve({ data, error: null }),
    maybeSingle: () => Promise.resolve({ data, error: null }),
    then: (r) => Promise.resolve({ data, error: null }).then(r),
  }
  return reponse
}

beforeEach(() => {
  rpc.mockReset()
  from.mockReset()
  from.mockImplementation((table) => {
    if (table === 'enterprises') return chaine(ENTREPRISE)
    if (table === 'countries_payroll_config') return chaine(CONFIG_DU_JOUR)
    //  Aucune cotisation ni tranche propre à l'entreprise : on veut voir
    //  précisément ce que la résolution datée apporte.
    return chaine(null)
  })
})

// ── ① Sans date, on ne résout pas ────────────────────────────────────────

it('sans date de référence, la résolution n’est PAS tentée', async () => {
  const config = await TaxationService.getEnterprisePayrollConfig('ent-1')
  expect(rpc).not.toHaveBeenCalled()
  expect(config.regles_datees).toBe(false)
  expect(config.regles_datees_motif).toMatch(/Aucune date/)
  //  Et les règles du jour sont bien celles qui servent.
  expect(config.taxBrackets[0].tax_rate).toBe(99)
})

// ── ② Avec date, la version datée gagne ──────────────────────────────────

it('avec une date, ce sont les tranches de la VERSION qui sont appliquées', async () => {
  rpc.mockResolvedValue({ data: [VERSION_DATEE], error: null })

  const config = await TaxationService.getEnterprisePayrollConfig('ent-1', {
    dateReference: '2026-04-01',
  })

  //  ⚠️ Si le branchement ne marchait pas, on lirait 99 % : la config du
  //     jour. C'est le seul signe qui distingue les deux chemins.
  expect(config.taxBrackets[0].tax_rate).toBe(10)
  expect(config.contributions[0].contribution_code).toBe('VERSION')
  expect(config.regles_datees).toBe(true)
  expect(config.regles_datees_motif).toBeNull()
  //  Et la date passée à la base est CELLE DU BULLETIN, jamais « aujourd'hui ».
  expect(rpc).toHaveBeenCalledWith('encheck_config_pays_a_la_date', {
    p_pays: 'BJ', p_date: '2026-04-01',
  })
})

it('un bulletin de mars et un bulletin d’octobre demandent chacun leur date', async () => {
  rpc.mockResolvedValue({ data: [VERSION_DATEE], error: null })
  await TaxationService.getEnterprisePayrollConfig('ent-1', { dateReference: '2026-03-01' })
  await TaxationService.getEnterprisePayrollConfig('ent-1', { dateReference: '2026-10-01' })
  const dates = rpc.mock.calls.map(c => c[1].p_date)
  expect(dates).toEqual(['2026-03-01', '2026-10-01'])
})

// ── ③ Zéro ligne n'est pas « la config du jour » ─────────────────────────

it('aucune version connue : on le DIT, on ne fait pas semblant', async () => {
  rpc.mockResolvedValue({ data: [], error: null })
  const config = await TaxationService.getEnterprisePayrollConfig('ent-1', {
    dateReference: '1960-01-01',
  })
  expect(config.regles_datees).toBe(false)
  expect(config.regles_datees_motif).toMatch(/Aucune version connue/)
  //  Le calcul continue avec la config du jour — mais le bulletin saura
  //  qu'il n'est pas daté.
  expect(config.taxBrackets[0].tax_rate).toBe(99)
})

// ── ④ Une base sans la fonction ne casse pas une paie ────────────────────

it('une fonction absente ne casse pas le calcul, elle se signale', async () => {
  rpc.mockResolvedValue({
    data: null,
    error: { code: 'PGRST202', message: 'Could not find the function' },
  })
  const config = await TaxationService.getEnterprisePayrollConfig('ent-1', {
    dateReference: '2026-04-01',
  })
  expect(config.regles_datees).toBe(false)
  expect(config.regles_datees_motif).toMatch(/Could not find the function/)
  expect(config.taxBrackets).toHaveLength(1)
})

it('une exception de la base ne casse pas non plus', async () => {
  rpc.mockRejectedValue(new Error('réseau'))
  const config = await TaxationService.getEnterprisePayrollConfig('ent-1', {
    dateReference: '2026-04-01',
  })
  expect(config.regles_datees).toBe(false)
  expect(config.regles_datees_motif).toMatch(/réseau/)
})

// ── La devise suit la version, pas la ligne du jour ──────────────────────

it('la devise de la version datée prime : un pays qui change de devise change aussi ses anciens bulletins', async () => {
  rpc.mockResolvedValue({
    data: [{ ...VERSION_DATEE, currency: 'XAF' }], error: null,
  })
  const config = await TaxationService.getEnterprisePayrollConfig('ent-1', {
    dateReference: '2020-01-01',
  })
  expect(config.currency).toBe('XAF')
})
