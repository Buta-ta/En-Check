// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ bonus: vi.fn(), allowance: vi.fn(), deduction: vi.fn(), periodDeduction: vi.fn(), audit: vi.fn(), error: false }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: table => {
  const q = { select: () => q, eq: () => q, single: async () => ({ data: m.error ? null : { id: 'ent', country_code: 'BJ', currency: 'XOF' }, error: m.error }), order: async () => ({ data: [], error: m.error }) }
  return q
} } }))
vi.mock('../../services/payrollService', () => ({ default: { savePayrollBonus: m.bonus, saveEmployeeAllowance: m.allowance, saveEmployeeDeduction: m.deduction, savePayrollDeduction: m.periodDeduction, logAuditAction: m.audit } }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../PaieDrawer', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../BulletinModales', () => {
  const Form = ({ onSave, onClose, employeeId, defaultEmployeeId }) => <div><span>Salarié : {employeeId || defaultEmployeeId}</span><button onClick={() => onSave({ employee_id: 'autre', name: 'Test', amount: 500, monthly_amount: 500 })}>Confirmer</button><button onClick={onClose}>Retour</button></div>
  return { AllowanceModal: Form, DeductionModal: Form, LoanModal: Form, BonusModal: Form, PeriodDeductionModal: Form }
})
import ModalePrimesRetenues from '../ModalePrimesRetenues'
let host, root
const salaries = [{ id: 's1', first_name: 'Ada', last_name: 'B', matricule: '1' }]
const cliquer = async texte => { const bouton = [...host.querySelectorAll('button')].find(b => b.textContent.includes(texte)); expect(bouton).toBeTruthy(); await act(async () => bouton.click()) }
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; vi.clearAllMocks(); m.error = false; m.bonus.mockResolvedValue(true); m.allowance.mockResolvedValue(true); m.deduction.mockResolvedValue(true); m.audit.mockResolvedValue(); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('accès commun aux primes et retenues', () => {
  it('préserve la personne et la période pour une prime ponctuelle', async () => {
    const onSaved = vi.fn()
    await act(async () => root.render(<ModalePrimesRetenues enterpriseId="ent" employees={salaries} initialEmployeeId="s1" initialPeriodStart="2026-10-01" initialPeriodEnd="2026-10-31" periodLocked adminId="a1" onSaved={onSaved} onClose={() => {}} />))
    expect(host.querySelector('#pr-salarie').value).toBe('s1')
    await cliquer('Prime ponctuelle')
    expect(host.textContent).toContain('Salarié : s1')
    await cliquer('Confirmer')
    expect(m.bonus).toHaveBeenCalledWith(expect.objectContaining({ employee_id: 's1', enterprise_id: 'ent', period_start: '2026-10-01', period_end: '2026-10-31', created_by: 'a1' }))
    expect(onSaved).toHaveBeenCalledOnce()
    expect(host.querySelector('#pr-salarie').value).toBe('s1')
  })
  it('ne permet pas un élément ponctuel sans période, mais permet les règles récurrentes', async () => {
    await act(async () => root.render(<ModalePrimesRetenues enterpriseId="ent" employees={salaries} initialEmployeeId="s1" onClose={() => {}} />))
    const bouton = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Prime ponctuelle'))
    expect(bouton.disabled).toBe(true)
    await cliquer('Prime récurrente')
    await cliquer('Confirmer')
    expect(m.allowance).toHaveBeenCalledWith(expect.objectContaining({ employee_id: 's1', enterprise_id: 'ent' }))
  })
  it('bloque la saisie lorsque les données de paie ne sont pas lisibles', async () => {
    m.error = true
    await act(async () => root.render(<ModalePrimesRetenues enterpriseId="ent" employees={salaries} initialEmployeeId="s1" onClose={() => {}} />))
    expect(host.textContent).toContain('Impossible de lire')
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })
  it('conserve le formulaire si l’enregistrement échoue', async () => {
    m.deduction.mockResolvedValue(false)
    await act(async () => root.render(<ModalePrimesRetenues enterpriseId="ent" employees={salaries} initialEmployeeId="s1" onClose={() => {}} />))
    await cliquer('Retenue récurrente')
    await cliquer('Confirmer')
    expect(host.textContent).toContain('Confirmer')
    expect(m.audit).not.toHaveBeenCalled()
  })
})
