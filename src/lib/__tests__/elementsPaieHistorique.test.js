import { describe, expect, it } from 'vitest'
import { photographierElementsPaie, elementsPaieHistoriques } from '../elementsPaieHistorique'
const sources = {
  recurringAllowances: [{ id: 'a', custom_name: 'Transport', amount: 10000, calculation_type: 'fixed', allowance_types: { name: 'Transport', secret: 'non' } }],
  recurringDeductions: [{ id: 'd', name: 'Prêt', monthly_amount: 5000, remaining_balance: 0, calculation_type: 'remaining', beneficiary_account: 'secret' }],
  periodBonuses: [{ id: 'b', name: 'Prime', amount: 2000, cnss_rubrique: 'autres' }],
  periodDeductions: [],
}
describe('photographie des éléments de paie', () => {
  it('conserve les paramètres utiles sans exposer le compte du bénéficiaire', () => {
    const photo = photographierElementsPaie(sources)
    expect(photo.recurringDeductions[0]).toMatchObject({ remaining_balance: 0, monthly_amount: 5000 })
    expect(photo.recurringDeductions[0]).not.toHaveProperty('beneficiary_account')
    sources.recurringAllowances[0].amount = 90000
    expect(elementsPaieHistoriques({ details: { elements_paie_snapshot: photo } }).recurringAllowances[0].amount).toBe(10000)
    sources.recurringAllowances[0].amount = 10000
  })
  it('distingue absence ancienne et photographie invalide', () => {
    expect(elementsPaieHistoriques({ details: {} })).toBeNull()
    expect(() => elementsPaieHistoriques({ details: { elements_paie_snapshot: { version: 1, periodBonuses: [] } } })).toThrow(/illisible/)
    expect(() => photographierElementsPaie({})).toThrow(/incomplètes/)
  })
})
