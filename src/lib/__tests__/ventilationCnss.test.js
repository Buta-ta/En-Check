import { describe, expect, it } from 'vitest'
import { ventilerBulletinCnss, qualifierGainsConnusCnss } from '../ventilationCnss'

const ligne = (amount, rubrique, extra = {}) => ({ amount, cnss_rubrique: rubrique, ...extra })
const bulletin = gains => ({ gross_salary: 50000, details: { earnings: gains } })
describe('ventilation CNSS depuis la paie', () => {
  it('ventile une fois chaque gain qualifié et rapproche le brut', () => {
    const r = ventilerBulletinCnss(bulletin([
      ligne(40000, 'brut'), ligne(5000, 'autres'),
      ligne(5000, 'rappel', { cnss_periodes_rappel: [{ debut: '2026-01-01', fin: '2026-01-31' }] }),
    ]))
    expect(r.ok).toBe(true)
    expect(r.ventilation).toMatchObject({ brut: 40000, autres: 5000, rappel: 5000, periodeRappel: 'Du 01/01/2026 au 31/01/2026' })
  })
  it('ne classe pas une indemnité au seul vu de son libellé', () => {
    const r = ventilerBulletinCnss(bulletin([{ label: 'Indemnité de licenciement', amount: 50000 }]))
    expect(r.ok).toBe(false)
    expect(r.anomalies.join()).toContain('non qualifiée')
  })
  it('bloque un brut divergent, notamment un rappel absent du brut', () => {
    const r = ventilerBulletinCnss(bulletin([ligne(50000, 'brut'), ligne(5000, 'rappel', { cnss_periodes_rappel: [{ debut: '2026-01-01', fin: '2026-01-31' }] })]))
    expect(r.ok).toBe(false)
    expect(r.anomalies.join()).toContain('ne correspondent pas')
  })
  it('refuse les périodes invalides, les reprises négatives et les données absentes', () => {
    expect(ventilerBulletinCnss(bulletin([ligne(50000, 'rappel')])).ok).toBe(false)
    expect(ventilerBulletinCnss(bulletin([ligne(-1, 'brut')])).ok).toBe(false)
    expect(ventilerBulletinCnss({ gross_salary: 0, details: {} }).ok).toBe(false)
  })
})


describe('qualification explicite des gains connus', () => {
  it('ne déduit jamais la catégorie des libellés ou des codes hors source', () => {
    const gains = [
      { code: 'base_salary', source: 'profile', amount: 40000 },
      { code: 'fixed_bonus', source: 'profile', amount: 10000 },
      { code: 'bonus_1', source: 'period_bonus', label: 'Salaire de base', amount: 5 },
      { code: 'base_salary', source: 'imported', amount: 1 },
    ]
    const resultat = qualifierGainsConnusCnss(gains, 'BJ')
    expect(resultat.map(l => l.cnss_rubrique)).toEqual(['brut', 'autres', undefined, undefined])
    expect(gains[0].cnss_rubrique).toBeUndefined()
    expect(qualifierGainsConnusCnss(gains, 'CG')).toBe(gains)
  })
})

describe('montants décimaux cohérents avec le contrôle serveur', () => {
  it('additionne 0,1 et 0,2 sans artefact binaire', () => {
    const r = ventilerBulletinCnss({ gross_salary: '0.30', details: { earnings: [ligne(0.1, 'brut'), ligne(0.2, 'brut')] } })
    expect(r.ok).toBe(true)
    expect(r.ventilation.brut).toBe(0.3)
  })
  it('refuse un écart même inférieur au millième et un gain texte', () => {
    expect(ventilerBulletinCnss({ gross_salary: 1.0001, details: { earnings: [ligne(1, 'brut')] } }).ok).toBe(false)
    expect(ventilerBulletinCnss({ gross_salary: 1, details: { earnings: [ligne('1', 'brut')] } }).ok).toBe(false)
  })
  it('refuse une somme qui perdrait de la précision au passage en JSON', () => {
    expect(ventilerBulletinCnss({ gross_salary: 9007199254740991, details: { earnings: [ligne(9007199254740991, 'brut'), ligne(0.1, 'brut')] } }).ok).toBe(false)
  })
})
