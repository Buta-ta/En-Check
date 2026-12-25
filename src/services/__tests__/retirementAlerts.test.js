import { describe, expect, it } from 'vitest'
import { classifierAlerteRetraite } from '../retirementAlerts'

const today = new Date('2026-11-08T12:00:00.000Z')
const employee = (date_of_birth, overrides = {}) => ({
  id: 'employee-1', enterprise_id: 'enterprise-1', date_of_birth,
  enterprises: { country_code: 'BJ' }, ...overrides,
})
const settings = new Map([['enterprise-1', { enabled: true, lead_months: [12, 6, 3] }]])

describe('rappels retraite avec données de naissance incomplètes ou non vérifiées', () => {
  it('retourne une échéance estimée seulement avec une date complète vérifiée', () => {
    const alert = classifierAlerteRetraite(employee('1967-05-01'), {
      birth_date_verified_at: '2026-10-01T12:00:00Z', verified_birth_date: '1967-05-01',
    }, settings, today)
    expect(alert).toMatchObject({ type: 'confirmed', milestoneDate: '2027-05-01', leadMonths: [12, 6, 3] })
    expect(alert.message).toContain('échéance estimée le 2027-05-01')
    expect(alert.message).toContain('12 mois')
  })

  it('demande une vérification RH si la date complète est proche mais non vérifiée', () => {
    const alert = classifierAlerteRetraite(employee('1967-05-01'), null, settings, today)
    expect(alert).toMatchObject({ type: 'verify' })
    expect(alert.message).toContain('Date de naissance non vérifiée; échéance à confirmer')
    expect(alert.message).not.toContain('2027-05-01')
  })

  it('affiche une plage d’âge pour une année seule proche du repère', () => {
    const alert = classifierAlerteRetraite(employee('1967'), null, settings, today)
    expect(alert).toMatchObject({ type: 'year_only', ageRange: [58, 59] })
    expect(alert.message).toContain('58–59 ans (environ 59 ans)')
    expect(alert.message).toContain('Aucune échéance précise')
  })

  it('signale une date à renseigner sans fabriquer un âge', () => {
    expect(classifierAlerteRetraite(employee(null), null, settings, today)).toMatchObject({
      type: 'missing', message: 'Date de naissance à renseigner.',
    })
    expect(classifierAlerteRetraite(employee('date inconnue'), null, settings, today)?.ageRange).toBeUndefined()
  })

  it('ne crée pas d’alerte d’âge quand la date est encore loin du délai configuré', () => {
    expect(classifierAlerteRetraite(employee('1980'), null, settings, today)).toBeNull()
    expect(classifierAlerteRetraite(employee('1967-05-01'), null, new Map([['enterprise-1', { enabled: false }]]), today)).toBeNull()
  })
})
