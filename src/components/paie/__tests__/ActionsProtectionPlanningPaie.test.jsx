// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ActionsProtectionPlanningPaie from '../ActionsProtectionPlanningPaie'

const toastMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: toastMock }))

const enterpriseId = '10000000-0000-4000-8000-000000000001'
const employeeId = '30000000-0000-4000-8000-000000000001'
const bulletinId = '40000000-0000-4000-8000-000000000001'
const periodStart = '2026-12-01'
const periodEnd = '2026-12-02'
const employee = { id: employeeId, enterprise_id: enterpriseId, first_name: 'Ada', last_name: 'Test' }
const row = {
  employee, grossSalary: 1000, netSalary: 900, employerCost: 1100,
  enterprise_id: enterpriseId, employee_id: employeeId,
  period_start: periodStart, period_end: periodEnd, currency: 'XOF', details: {},
}
const dataBulletin = {
  id: bulletinId, employee_id: employeeId,
  period_start: periodStart, period_end: periodEnd, etabli: true,
}
const protectionsPaie = {
  statut: 'disponible',
  parEmploye: {
    [employeeId]: {
      statut: 'disponible',
      jours: Object.fromEntries([periodStart, periodEnd].map(date => [date, { date, etat: 'libre', verrousPeriode: [] }])),
    },
  },
}

let root, node, client, buildPayslipData
const props = () => ({
  client, employee, enterpriseId, periodStart, periodEnd, protectionsPaie,
  row, previewRows: [row], requestId: 1, buildPayslipData, formatAmount: String,
  S: {}, P: {},
})
async function flush() {
  await act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve() })
}
const bouton = texte => [...node.querySelectorAll('button')].find(element => element.textContent.includes(texte))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  toastMock.error.mockReset()
  toastMock.success.mockReset()
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  buildPayslipData = vi.fn(() => ({ ...row }))
  client = { rpc: vi.fn(async nom => {
    if (nom === 'encheck_paie_bulletin_etablir_v2') return { data: dataBulletin, error: null }
    return { data: null, error: { code: 'PGRST202' } }
  }) }
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.restoreAllMocks()
})

describe('commandes de protection depuis l’aperçu Paie', () => {
  it('n’établit pas le bulletin avant la case de confirmation explicite de l’aperçu', async () => {
    await act(async () => root.render(<ActionsProtectionPlanningPaie {...props()} />))
    await flush()

    const ouvrir = bouton('Établir durablement')
    expect(ouvrir.disabled).toBe(false)
    await act(async () => ouvrir.click())
    expect(node.textContent).toContain('J’ai relu l’aperçu de cette période')

    const confirmer = bouton('Confirmer l’établissement durable')
    expect(confirmer.disabled).toBe(true)
    expect(client.rpc).not.toHaveBeenCalledWith('encheck_paie_bulletin_etablir_v2', expect.anything())

    const caseConfirmation = node.querySelector('input[type="checkbox"]')
    await act(async () => caseConfirmation.click())
    expect(confirmer.disabled).toBe(false)
    await act(async () => confirmer.click())
    await flush()

    expect(buildPayslipData).toHaveBeenCalledWith(row)
    expect(client.rpc).toHaveBeenCalledWith('encheck_paie_bulletin_etablir_v2', {
      p_enterprise: enterpriseId,
      p_employee: employeeId,
      p_debut: periodStart,
      p_fin: periodEnd,
      p_photographie: { ...row },
      p_confirmation_explicit: true,
    })
    expect(client.rpc).not.toHaveBeenCalledWith('encheck_paie_bulletin_etablir_v1', expect.anything())
    expect(toastMock.success).toHaveBeenCalledWith(expect.stringContaining('Il n’a pas été envoyé ni payé.'))
  })
  it('ne propose l’établissement sur historique qu’après une réponse serveur complète et favorable', async () => {
    const historique = { ...protectionsPaie, parEmploye: { [employeeId]: { statut: 'disponible', jours: Object.fromEntries([periodStart, periodEnd].map(date => [date, { date, etat: 'historique_a_verifier', verrousPeriode: [] }])) } } }
    client.rpc.mockImplementation(async nom => nom === 'encheck_paie_conflit_etablissement_possible_v1'
      ? { data: { enterprise_id: enterpriseId, employee_id: employeeId, debut: periodStart, fin: periodEnd, possible: false } }
      : { data: dataBulletin })
    await act(async () => root.render(<ActionsProtectionPlanningPaie {...props()} protectionsPaie={historique} />))
    await flush()
    expect(bouton('Établir durablement').disabled).toBe(true)
    client.rpc.mockImplementation(async nom => nom === 'encheck_paie_conflit_etablissement_possible_v1'
      ? { data: { enterprise_id: enterpriseId, employee_id: employeeId, debut: periodStart, fin: periodEnd, possible: true } }
      : { data: dataBulletin })
    await act(async () => window.dispatchEvent(new Event('encheck:planning-protection-change')))
    await flush()
    expect(bouton('Établir durablement').disabled).toBe(false)
    await act(async () => bouton('Établir durablement').click())
    expect(bouton('Confirmer l’établissement durable').disabled).toBe(true)
  })

})
