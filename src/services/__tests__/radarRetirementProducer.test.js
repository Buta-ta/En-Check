import { describe, expect, it } from 'vitest'
import { classifierRappelRetraite } from '../../../supabase/functions/radar-daily-rest/retirement.js'

const employee = { id: 'e1', country_code: 'BJ', date_of_birth: '1967-11-20' }
const settings = { enabled: true, lead_months: [12, 6, 3] }

describe('producteur de rappels RH retraite', () => {
  it('produit un rappel préparatoire avec une date vérifiée, sans verdict de pension', () => {
    const result = classifierRappelRetraite(employee, {
      birth_date_verified_at: '2025-01-01T00:00:00Z', verified_birth_date: employee.date_of_birth,
    }, settings, new Date('2026-11-21T12:00:00Z'))
    expect(result).toMatchObject({ type: 'confirmed', milestoneDate: '2027-11-20', verified: true })
    expect(result.message).toContain('À confirmer auprès de la CNSS')
  })

  it('marque une naissance non vérifiée comme preuve partielle et ne fixe pas de date', () => {
    const result = classifierRappelRetraite(employee, null, settings, new Date('2026-11-21T12:00:00Z'))
    expect(result).toMatchObject({ type: 'verify', milestoneDate: null, verified: false })
    expect(result.message).toContain('aucune échéance précise')
  })

  it('traite une année seule en intervalle d’âge, pas en échéance exacte', () => {
    const result = classifierRappelRetraite({ ...employee, date_of_birth: '1966' }, null, settings, new Date('2026-11-08T12:00:00Z'))
    expect(result).toMatchObject({ type: 'year_only', milestoneDate: null, verified: false })
  })

  it('ignore les autres pays et respecte une désactivation explicite', () => {
    expect(classifierRappelRetraite({ ...employee, country_code: 'SN' }, null, settings)).toBeNull()
    expect(classifierRappelRetraite(employee, { reminder_enabled: false }, settings)).toBeNull()
  })
})
