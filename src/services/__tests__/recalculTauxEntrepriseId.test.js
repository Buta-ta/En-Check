// src/services/__tests__/recalculTauxEntrepriseId.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 199 — LE TAUX ARRIVE-T-IL VRAIMENT AU RECALCUL ?
//
//  ⚠️ Le défaut que ce fichier empêche de revenir.
//
//     Le paramètre de `recalculerPeriode` s'écrit à l'anglaise
//     (`enterpriseId`), la clé attendue par `tauxPourPeriode` à la française
//     (`entrepriseId`). Le code écrivait `{ entrepriseId }` — un shorthand qui
//     cherche une variable inexistante : `ReferenceError`, AVALÉE par le
//     `try/catch` voisin, qui se contentait d'un
//     « Taux illisible — aucune valorisation ».
//
//     Résultat : le recalcul payait ZÉRO heure complémentaire, en silence, sur
//     des bulletins de rectification — alors que la paie ordinaire les paie.
//     Deux bulletins, deux vérités, sur le même salarié et le même mois.
//
//  ⚠️ POURQUOI CE TEST EST ÉCRIT AINSI.
//     On ne vérifie pas « le calcul est bon » (déjà couvert ailleurs) mais
//     « l'identifiant EST ARRIVÉ ». Un test qui se contenterait de vérifier
//     qu'il n'y a pas d'exception passerait, puisque le `catch` l'absorbe :
//     c'est précisément ce qui a laissé le bug vivre. On espionne donc l'appel.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it, vi, beforeEach } from 'vitest'

const appels = { taux: [] }

vi.mock('../../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) }) } }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), order: async () => ({ data: [], error: null }) }), order: async () => ({ data: [], error: null }) }) }) }) }))

vi.mock('../payrollService', () => ({
  default: {
    getPayrollSettings: vi.fn(async () => ({})),
    loadPayrollSourceData: vi.fn(async () => ({ employees: [], planningActif: false })),
    getImportedVariablesMap: vi.fn(async () => ({})),
    getEmployeePayrollProfiles: vi.fn(async () => []),
  },
}))

/*  ⚠️ C'EST LE CŒUR DU TEST : on note AVEC QUELS ARGUMENTS on est appelé. */
vi.mock('../tauxHeuresComplementairesService', () => ({
  tauxPourPeriode: vi.fn(async (args) => {
    appels.taux.push(args)
    return { ok: true, taux: 0.12 }
  }),
}))

vi.mock('../rectificationBulletins', () => ({ rectifierBulletin: vi.fn() }))

const { recalculerPeriode } = await import('../recalculEntreprisesBjn')

beforeEach(() => { appels.taux = [] })

describe('⚠️ le taux reçoit un identifiant d’entreprise RÉEL', () => {
  it('l’identifiant passé à `tauxPourPeriode` est celui de l’entreprise demandée', async () => {
    await recalculerPeriode('ent-42', '2026-01-01', '2026-01-31')

    expect(appels.taux).toHaveLength(1)
    //  ⚠️ La clé est à la FRANÇAISE parce que c'est ce que le service attend.
    expect(appels.taux[0].entrepriseId).toBe('ent-42')
    //  ⚠️ Et elle n'est pas `undefined` : c'est exactement ce que produisait
    //     le shorthand d'une variable inexistante avant le correctif.
    expect(appels.taux[0].entrepriseId).not.toBeUndefined()
  })

  it('la période est transmise intacte — un taux n’est pas valable hors de sa fenêtre', async () => {
    await recalculerPeriode('ent-42', '2026-02-01', '2026-02-28')
    expect(appels.taux[0].debut).toBe('2026-02-01')
    expect(appels.taux[0].fin).toBe('2026-02-28')
  })

  it('⚠️ un taux lu ne finit PAS dans « illisible » — le piège du try/catch muet', async () => {
    //  Avant le correctif, le `catch` transformait un ReferenceError en
    //  « taux illisible » : le recalcul continuait sans taux, donc à zéro.
    const espion = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await recalculerPeriode('ent-42', '2026-01-01', '2026-01-31')
    expect(espion).not.toHaveBeenCalled()
    espion.mockRestore()
  })
})

const PayrollService = (await import('../payrollService')).default
const { rectifierBulletin } = await import('../rectificationBulletins')
it.each([true, undefined])('un état Planning actif/inconnu (%s) ne recalcule pas les bulletins remis', async planningActif => {
  vi.mocked(PayrollService.loadPayrollSourceData).mockResolvedValueOnce({ employees: [], planningActif })
  await expect(recalculerPeriode('ent-42', '2026-01-01', '2026-01-31')).rejects.toThrow(/bulletins établis bloqué/)
  expect(rectifierBulletin).not.toHaveBeenCalled()
})
