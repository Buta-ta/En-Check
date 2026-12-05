// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ entreprise: null, select: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabaseEmployee: { auth: { signOut: vi.fn() } } }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({
  select: (champs) => { mocks.select(champs); return { eq: () => ({ single: async () => ({ data: mocks.entreprise }) }) } },
}) }) }))
import EmployeeAuthService from '../employeeAuthService'

beforeEach(() => {
  localStorage.clear()
  mocks.select.mockClear()
  mocks.entreprise = { is_active: true, module_espace_employe: true, timezone: 'Africa/Porto-Novo' }
  localStorage.setItem('employee', JSON.stringify({ id: 'emp-1', enterprise_id: 'ent-1', enterprise: { name: 'Entreprise' }, expiresAt: Date.now() + 60000 }))
})
afterEach(() => localStorage.clear())

describe('Fuseau de la session employé', () => {
  it('met à jour les sessions déjà ouvertes sans prendre le fuseau administrateur', async () => {
    localStorage.setItem('admin', JSON.stringify({ selectedEnterprise: { timezone: 'America/New_York' } }))
    const employee = await EmployeeAuthService.refreshFeatures()
    expect(mocks.select.mock.calls[0][0]).toContain('timezone')
    expect(employee.enterprise_timezone).toBe('Africa/Porto-Novo')
    expect(employee.enterprise.timezone).toBe('Africa/Porto-Novo')
    expect(JSON.parse(localStorage.getItem('employee')).enterprise_timezone).toBe('Africa/Porto-Novo')
  })
  it('conserve le fuseau dès la création de session', () => {
    const employee = EmployeeAuthService._buildEmployeeSession({ id: 'emp-1', enterprises: { id: 'ent-1', timezone: 'Africa/Porto-Novo' } })
    expect(employee.enterprise_timezone).toBe('Africa/Porto-Novo')
    expect(employee.enterprise.timezone).toBe('Africa/Porto-Novo')
  })
})
