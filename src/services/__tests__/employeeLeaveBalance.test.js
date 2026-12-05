import { beforeEach, describe, expect, it, vi } from 'vitest'
import LeaveBalanceService from '../leaveBalanceService'
import HolidayService from '../holidayService'

const mock = vi.hoisted(() => ({ employee: null, config: null, absences: [], requests: [], previous: null, previousError: null, rpcError: null, writes: [], calls: [] }))
vi.mock('../../lib/db', () => ({ db: () => ({
  rpc: name => ({ maybeSingle: async () => { mock.calls.push(['rpc', name]); return { data: mock.config, error: mock.rpcError } } }),
  from: table => {
    const q = {}
    for (const method of ['select', 'eq', 'gte', 'lte', 'in']) q[method] = (...args) => { mock.calls.push([table, method, ...args]); return q }
    q.single = async () => ({ data: mock.employee, error: null })
    q.maybeSingle = async () => table === 'payroll_settings' ? { data: mock.config, error: null } : { data: mock.previous, error: mock.previousError }
    q.upsert = async (payload) => { mock.writes.push([table, payload]); return { error: null } }
    q.then = (resolve, reject) => Promise.resolve({ data: table === 'absences' ? mock.absences : mock.requests, error: null }).then(resolve, reject)
    return q
  },
}) }))

beforeEach(() => {
  mock.employee = { id: 'e1', enterprise_id: 'ent1', hire_date: '2020-01-01', first_name: 'Awa', last_name: 'Exemple' }
  mock.config = { employee_id: 'e1', enterprise_id: 'ent1', leave_days_per_month: 2.5, annual_leave_cap: 30, leave_carry_over: true, leave_reference_date: 'hire_date' }
  mock.absences = [{ start_date: '2026-02-02', end_date: '2026-02-06', count_holidays_as_leave: false }]
  mock.requests = [{ start_date: '2026-03-02', end_date: '2026-03-04', leave_type: 'conge_paye' }]
  mock.previous = { balance: 4 }; mock.previousError = null; mock.rpcError = null; mock.calls = []; mock.writes = []
  vi.restoreAllMocks()
  vi.spyOn(HolidayService, 'getHolidaysForEnterprise').mockResolvedValue([])
})

describe('Solde de congés en lecture employé', () => {
  it('calcule avec les vrais paramètres, le report et les demandes sans écrire le solde', async () => {
    const value = await LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })
    expect(value).toMatchObject({ total_acquired: 30, total_taken: 5, total_pending: 3, pending_calendar_days: 3, carry_over_previous: 4, balance: 26 })
    expect(mock.calls).toContainEqual(['rpc', 'encheck_employee_leave_config'])
    expect(mock.calls.some(c => c[0] === 'payroll_settings')).toBe(false)
    expect(mock.writes).toEqual([])
    expect(HolidayService.getHolidaysForEnterprise).toHaveBeenCalledWith('ent1', 2026, { strict: true })
  })
  it('rejette une session ne correspondant pas au salarié ou à son entreprise', async () => {
    mock.config.employee_id = 'autre'
    await expect(LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })).rejects.toThrow('inaccessible')
    mock.config.employee_id = 'e1'; mock.config.enterprise_id = 'autre'
    await expect(LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })).rejects.toThrow('inaccessible')
    expect(mock.writes).toEqual([])
  })
  it('ne transforme pas une panne de paramètres, de report ou de fériés en solde fictif', async () => {
    mock.rpcError = new Error('RPC indisponible')
    await expect(LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })).rejects.toThrow('RPC indisponible')
    mock.rpcError = null; mock.previousError = new Error('Report indisponible')
    await expect(LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })).rejects.toThrow('Report indisponible')
    mock.previousError = null; HolidayService.getHolidaysForEnterprise.mockRejectedValue(new Error('Fériés indisponibles'))
    await expect(LeaveBalanceService.calculateBalance('e1', 2026, { employeeReadOnly: true })).rejects.toThrow('Fériés indisponibles')
  })
  it('conserve le recalcul et l’écriture pour le parcours administrateur', async () => {
    const value = await LeaveBalanceService.calculateBalance('e1', 2026)
    expect(mock.writes).toHaveLength(1)
    expect(mock.writes[0]).toEqual(['employee_leave_balances', value])
    expect(mock.calls.some(c => c[0] === 'payroll_settings')).toBe(true)
    expect(mock.calls.some(c => c[0] === 'rpc')).toBe(false)
  })
})
