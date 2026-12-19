import { describe, expect, it, vi } from 'vitest'
import { etablirBulletinPaie } from '../ecritureProtectionPlanning'

const ENTERPRISE = '10000000-0000-4000-8000-000000000001'
const EMPLOYEE = '30000000-0000-4000-8000-000000000001'
const BULLETIN = '40000000-0000-4000-8000-000000000001'
const PERIOD_START = '2026-12-01'
const PERIOD_END = '2026-12-31'

function photographie() {
  return {
    enterprise_id: ENTERPRISE,
    employee_id: EMPLOYEE,
    period_start: PERIOD_START,
    period_end: PERIOD_END,
    currency: 'XOF',
    gross_salary: 1000,
    net_salary: 900,
    details: {},
  }
}

describe('établissement durable — confirmation explicite', () => {
  it('ne fait aucun appel RPC tant que l’aperçu n’a pas été explicitement confirmé', async () => {
    const rpc = vi.fn()
    const resultat = await etablirBulletinPaie({ rpc }, photographie())

    expect(resultat.ok).toBe(false)
    expect(resultat.message).toMatch(/confirmation explicite/i)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('appelle uniquement la v2 avec l’indicateur explicite après confirmation', async () => {
    const data = {
      id: BULLETIN,
      employee_id: EMPLOYEE,
      period_start: PERIOD_START,
      period_end: PERIOD_END,
      etabli: true,
    }
    const rpc = vi.fn().mockResolvedValue({ data, error: null })
    const photo = photographie()
    const resultat = await etablirBulletinPaie({ rpc }, photo, true)

    expect(resultat).toEqual({ ok: true, data })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('encheck_paie_bulletin_etablir_v2', {
      p_enterprise: ENTERPRISE,
      p_employee: EMPLOYEE,
      p_debut: PERIOD_START,
      p_fin: PERIOD_END,
      p_photographie: photo,
      p_confirmation_explicit: true,
    })
    expect(rpc).not.toHaveBeenCalledWith('encheck_paie_bulletin_etablir_v1', expect.anything())
  })
})
