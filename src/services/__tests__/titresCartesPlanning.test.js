import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chargerTitresCartesPlanning,
  enregistrerTitreCartePlanning,
  validerTitreCartePlanning,
} from '../titresCartesPlanning.js'

const enterpriseId = '10000000-0000-4000-8000-000000000001'
const employeeId = '30000000-0000-4000-8000-000000000001'
const employeeId2 = '30000000-0000-4000-8000-000000000002'
const fromDate = '2026-11-23'
const toDate = '2026-11-29'
const date = '2026-11-24'

afterEach(() => vi.restoreAllMocks())

function lecture({
  entreprise = enterpriseId,
  employees = [employeeId],
  du = fromDate,
  au = toDate,
  titres = [{ employee_id: employeeId, date, titre: 'Garde de nuit' }],
  complet = true,
} = {}) {
  return { entreprise_id: entreprise, employees, du, au, complet, titres }
}

describe('titres des cartes de planning', () => {
  it('lit un périmètre complet et retourne les titres par employé et par date', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: lecture(), error: null })
    const resultat = await chargerTitresCartesPlanning({
      supabase: { rpc }, enterpriseId, employeeIds: [employeeId], fromDate, toDate,
    })

    expect(resultat).toEqual({ titres: { [`${employeeId}:${date}`]: 'Garde de nuit' }, error: null })
    expect(rpc).toHaveBeenCalledWith('encheck_planning_titres_cartes_lire', {
      p_enterprise: enterpriseId,
      p_employees: [employeeId],
      p_du: fromDate,
      p_au: toDate,
    })
  })

  it('refuse les réponses partielles, inter-entreprises, hors plage et dupliquées', async () => {
    const casInvalides = [
      lecture({ complet: false }),
      lecture({ entreprise: employeeId }),
      lecture({ employees: [employeeId2] }),
      lecture({ du: '2026-11-22' }),
      lecture({ titres: [
        { employee_id: employeeId, date, titre: 'Un' },
        { employee_id: employeeId, date, titre: 'Deux' },
      ] }),
      lecture({ titres: [{ employee_id: employeeId, date: '2026-12-01', titre: 'Hors plage' }] }),
    ]
    for (const data of casInvalides) {
      const resultat = await chargerTitresCartesPlanning({
        supabase: { rpc: vi.fn().mockResolvedValue({ data, error: null }) },
        enterpriseId, employeeIds: [employeeId], fromDate, toDate,
      })
      expect(resultat.titres).toEqual({})
      expect(resultat.error).toContain('invalide')
    }
  })

  it('valide le périmètre avant le RPC', async () => {
    const rpc = vi.fn()
    const resultat = await chargerTitresCartesPlanning({
      supabase: { rpc }, enterpriseId, employeeIds: [employeeId, employeeId], fromDate, toDate,
    })

    expect(resultat.error).toContain('Périmètre')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('normalise le texte, autorise l’effacement et limite à 60 caractères', () => {
    expect(validerTitreCartePlanning('  Équipe A  ')).toEqual({ titre: 'Équipe A' })
    expect(validerTitreCartePlanning('   ')).toEqual({ titre: null })
    expect(validerTitreCartePlanning(null)).toEqual({ titre: null })
    expect(validerTitreCartePlanning('😀'.repeat(60))).toEqual({ titre: '😀'.repeat(60) })
    expect(validerTitreCartePlanning('😀'.repeat(61)).error).toContain('60 caractères')
    expect(validerTitreCartePlanning(42).error).toContain('texte')
  })

  it('enregistre seulement le titre associé à la date et confirme le retour du serveur', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        enregistre: true,
        entreprise_id: enterpriseId,
        employee_id: employeeId,
        jour: date,
        titre: 'Garde de nuit',
      },
      error: null,
    })
    const resultat = await enregistrerTitreCartePlanning({
      supabase: { rpc }, enterpriseId, employeeId, date, titre: '  Garde de nuit  ',
    })

    expect(resultat).toEqual({ success: true, titre: 'Garde de nuit' })
    expect(rpc).toHaveBeenCalledWith('encheck_planning_titre_carte_enregistrer', {
      p_enterprise: enterpriseId, p_employee: employeeId, p_jour: date, p_titre: 'Garde de nuit',
    })
  })

  it('envoie null pour effacer le titre, sans payload horaire', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { enregistre: true, entreprise_id: enterpriseId, employee_id: employeeId, jour: date, titre: null },
      error: null,
    })
    const resultat = await enregistrerTitreCartePlanning({ supabase: { rpc }, enterpriseId, employeeId, date, titre: '' })

    expect(resultat).toEqual({ success: true, titre: null })
    expect(rpc.mock.calls[0][1]).toEqual({
      p_enterprise: enterpriseId, p_employee: employeeId, p_jour: date, p_titre: null,
    })
    expect(JSON.stringify(rpc.mock.calls[0][1])).not.toMatch(/horaire|debut|fin|exception/i)
  })

  it('refuse une réponse de sauvegarde qui ne confirme pas exactement la carte visée', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { enregistre: true, entreprise_id: enterpriseId, employee_id: employeeId2, jour: date, titre: 'Autre carte' },
      error: null,
    })
    const resultat = await enregistrerTitreCartePlanning({ supabase: { rpc }, enterpriseId, employeeId, date, titre: 'Nom' })

    expect(resultat.success).toBe(false)
    expect(resultat.error).toContain('réponse')
  })

  it('ne lance pas le RPC pour un titre trop long ou une date invalide', async () => {
    const rpc = vi.fn()
    const client = { rpc }
    const tropLong = await enregistrerTitreCartePlanning({ supabase: client, enterpriseId, employeeId, date, titre: 'x'.repeat(61) })
    const mauvaiseDate = await enregistrerTitreCartePlanning({ supabase: client, enterpriseId, employeeId, date: '2026-02-30', titre: 'Nom' })

    expect(tropLong.success).toBe(false)
    expect(mauvaiseDate.success).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })
})
