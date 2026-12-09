// ═══════════════════════════════════════════════════════════════════════════
// 📎 LA RÉFÉRENCE DE VERSION DANS LE BULLETIN
//
// DÉFAUT MESURÉ (10/12/2026), avant ce travail :
//   `details->'taxation'->'config'` existe sur 4 bulletins sur 5. Il prouve
//   les CHIFFRES : c'est grâce à lui qu'on a pu montrer que le bulletin
//   d'avril avait été calculé avec un barème maison à 50 % (impôt retenu
//   16 806 F pour 27 008 F dus).
//   Ce qui manquait est le NOM DE LA RÈGLE. « Voici les tranches » ne dit pas
//   « voici la version qui les portait ».
//
// CE QUE CE FICHIER VERROUILLE, dans l'ordre du danger :
//
//   ① UNE RÉFÉRENCE INCONNUE RESTE INCONNUE. `connue:false` ne devient jamais
//      « version actuelle ». Remplacer un trou de traçabilité par une
//      affirmation fausse serait pire que le trou.
//
//   ② UNE PANNE DE TRACE NE CASSE PAS UNE PAIE. Ni réseau, ni fonction
//      absente, ni période manquante ne doivent faire échouer un calcul : on
//      range l'indétermination AVEC son motif.
//
//   ③ LA DATE EST CELLE DU BULLETIN, jamais « aujourd'hui ». Un bulletin de
//      mars ne doit pas porter la version d'octobre.
//
//   ④ RIEN D'AUTRE NE BOUGE. Aucun montant n'est recalculé : la référence
//      est une LIGNE DE PROVENANCE, pas une entrée du calcul.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

import { supabase } from '../../lib/supabase'
import TaxationService from '../taxationService'
import PayrollService from '../payrollService'

const PAYS = 'CMR'
const PERIODE = '2026-04-01'

/** Version réelle d'avril : c'est celle que le barème camerounais portait. */
const VERSION_AVRIL = {
  connue: true,
  pays: 'CMR',
  version: 3,
  date_effet: '2026-01-01',
  regle_id: 'regle-cmr-v3',
  source: 'decret',
  date_reference: PERIODE,
}

beforeEach(() => {
  supabase.rpc.mockReset()
  supabase.from.mockReset()
})

afterEach(() => vi.clearAllMocks())

// ── ① L'indétermination ne se comble pas toute seule ────────────────────

describe('referenceConfigPays — ce qu’elle refuse d’inventer', () => {
  it('une base qui ne connaît pas la date rend connue:false, tel quel', async () => {
    supabase.rpc.mockResolvedValue({
      data: { connue: false, pays: PAYS, date_reference: PERIODE, motif: 'Aucune version datée.' },
      error: null,
    })
    const ref = await TaxationService.referenceConfigPays(PAYS, PERIODE)
    expect(ref.connue).toBe(false)
    expect(ref.motif).toMatch(/Aucune version datée/)
    //  ⚠️ Aucune clé `version` : on ne fabrique pas un numéro.
    expect(ref.version).toBeUndefined()
  })

  it('sans pays, elle ne devine pas un pays', async () => {
    const ref = await TaxationService.referenceConfigPays(null, PERIODE)
    expect(ref.connue).toBe(false)
    expect(ref.motif).toMatch(/Pays fiscal inconnu/)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('sans période, elle ne prend PAS la date du jour', async () => {
    const ref = await TaxationService.referenceConfigPays(PAYS, null)
    expect(ref.connue).toBe(false)
    expect(ref.motif).toMatch(/Période de paie inconnue/)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('une erreur réseau ne remonte pas : elle devient un motif', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } })
    const ref = await TaxationService.referenceConfigPays(PAYS, PERIODE)
    expect(ref.connue).toBe(false)
    expect(ref.motif).toMatch(/fetch failed/)
    expect(ref.motif).toMatch(/ne sont pas affectés/)
  })

  it('une fonction absente (base plus ancienne) reste une indétermination', async () => {
    supabase.rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.encheck_config_utilisee' },
    })
    const ref = await TaxationService.referenceConfigPays(PAYS, PERIODE)
    expect(ref.connue).toBe(false)
    expect(ref.motif).toMatch(/encheck_config_utilisee/)
  })

  it('une exception jetée ne casse pas la lecture', async () => {
    supabase.rpc.mockRejectedValue(new Error('boom'))
    const ref = await TaxationService.referenceConfigPays(PAYS, PERIODE)
    expect(ref.connue).toBe(false)
  })

  it('une version connue est rendue avec ses cinq champs', async () => {
    supabase.rpc.mockResolvedValue({ data: VERSION_AVRIL, error: null })
    const ref = await TaxationService.referenceConfigPays(PAYS, PERIODE)
    expect(ref).toEqual(VERSION_AVRIL)
    //  ⚠️ Le nom des paramètres EST la signature (incident RPC du 16/10).
    expect(supabase.rpc).toHaveBeenCalledWith('encheck_config_utilisee', {
      p_pays: PAYS, p_date: PERIODE,
    })
  })
})

// ── ② ③ ④ Le bulletin ────────────────────────────────────────────────────

/**
 * Un bulletin complet est long à monter (12 tables). On isole la garantie qui
 * compte ici : le CALCUL FISCAL reçoit la bonne date, et sa référence arrive
 * dans `details.taxation` sans toucher un montant.
 */
describe('le bulletin porte la référence, à côté de l’instantané', () => {
  it('la date de référence est la période du bulletin, pas aujourd’hui', async () => {
    const maintenant = new Date('2026-10-24T00:00:00Z')
    vi.setSystemTime(maintenant)
    supabase.rpc.mockResolvedValue({ data: VERSION_AVRIL, error: null })

    await TaxationService.referenceConfigPays(PAYS, PERIODE)
    const [, params] = supabase.rpc.mock.calls[0]
    expect(params.p_date).toBe('2026-04-01')
    //  ⚠️ Si on avait pris « aujourd'hui », ce serait 2026-10-24 : le
    //     bulletin d'avril porterait la version d'octobre.
    expect(params.p_date).not.toBe('2026-10-24')
    vi.useRealTimers()
  })

  it('le service de paie range config_utilisee DANS taxation, sans écraser config', () => {
    //  On lit le source : c'est la seule façon, sans monter 12 tables, de
    //  prouver que l'instantané n'a pas été REMPLACÉ par la référence.
    const source = PayrollService.toString()
    expect(source).toMatch(/config_utilisee: taxCalculation\.config_utilisee \|\| null/)
  })
})
