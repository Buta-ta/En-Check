import { expect, it } from 'vitest'
import { controlerPreparationPension, estimerIndemniteDepartRetraite } from '../retirementDecision'

const basePension = {
  regime: 'cnss_general', birthDate: '1966-01-01', verifiedBirthDate: '1966-01-01', birthVerifiedAt: '2026-01-01T00:00:00Z',
  insuranceMonths: 180, insuranceSource: 'cnss_statement', statementDate: '2026-01-01', statementDocumentId: 'statement-1',
  statementVerifiedAt: '2026-01-03T00:00:00Z', statementVerifiedMonths: 180, statementVerifiedSource: 'cnss_statement',
  statementVerifiedDate: '2026-01-01', statementVerifiedDocumentId: 'statement-1', cessationDate: '2026-02-01',
  cessationConfirmedDate: '2026-02-01', cessationConfirmedAt: '2026-01-04T00:00:00Z', cessationSource: 'lettre employeur',
}

it('montre les repères complétés sans jamais conclure à une admissibilité pension', () => {
  const result = controlerPreparationPension(basePension)
  expect(result.preparationComplete).toBe(true)
  expect(result.cnssConfirmationDocumented).toBe(false)
  expect(result.message).toMatch(/décision sur les droits appartient à la CNSS/)
  expect(result).not.toHaveProperty('eligible')
})

it('ne compte pas les mois non vérifiés et réclame les preuves CNSS manquantes', () => {
  const result = controlerPreparationPension({ ...basePension, statementVerifiedAt: null, insuranceMonths: 240 })
  expect(result.preparationComplete).toBe(false)
  expect(result.missing).toContain('statement')
  expect(result.checks.find(item => item.id === 'months').ok).toBe(false)
})

it('exige une confirmation explicite et sourcée de la cessation', () => {
  const result = controlerPreparationPension({ ...basePension, cessationConfirmedAt: null })
  expect(result.missing).toContain('cessation')
})

const baseIndemnity = {
  conventionName: 'CCG Bénin', conventionDocumentId: 'conv-1', conventionVerifiedAt: '2026-01-01',
  salaryReference: 300000, salarySource: 'moyenne documentée', salaryDocumentId: 'salary-1', salaryVerifiedAt: '2026-01-01',
  seniorityStartDate: '2000-01-01', verifiedSeniorityStartDate: '2000-01-01', seniorityVerifiedAt: '2026-01-01',
  indemnityBase: 200000, indemnityBaseSource: 'décompte licenciement vérifié', indemnityBaseDocumentId: 'calc-1', indemnityBaseVerifiedAt: '2026-01-01',
  percentage: 50, percentageSource: 'barème convention vérifié', percentageDocumentId: 'conv-1', percentageVerifiedAt: '2026-01-01',
}

it('calcule une estimation distincte avec plancher de trois mois et formule visible', () => {
  const result = estimerIndemniteDepartRetraite(baseIndemnity)
  expect(result.available).toBe(true)
  expect(result.amount).toBe(900000)
  expect(result.formula).toContain('max(')
  expect(result.note).toMatch(/jamais transmise automatiquement/)
})

it('ne produit aucun montant si convention ou source de salaire ne sont pas vérifiées', () => {
  const result = estimerIndemniteDepartRetraite({ ...baseIndemnity, conventionVerifiedAt: null, salaryVerifiedAt: null })
  expect(result.available).toBe(false)
  expect(result.amount).toBeNull()
  expect(result.missing).toContain('convention')
  expect(result.missing).toContain('salaire_reference')
})
