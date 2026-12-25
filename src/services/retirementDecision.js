import { dateAgeRetraite } from './retraiteCnss'

const present = value => value !== null && value !== undefined && String(value).trim() !== ''
const same = (a, b) => String(a || '') === String(b || '')

/** Prépare les éléments à examiner; ne décide jamais d'un droit à pension. */
export function controlerPreparationPension({ regime, birthDate, verifiedBirthDate, birthVerifiedAt, insuranceMonths, insuranceSource, statementDate, statementDocumentId, statementVerifiedAt, statementVerifiedMonths, statementVerifiedSource, statementVerifiedDate, statementVerifiedDocumentId, cessationDate, cessationConfirmedDate, cessationConfirmedAt, cessationSource, cessationDocumentId, cnssConfirmationDocumentId, cnssConfirmationVerifiedAt } = {}) {
  const birthOk = Boolean(present(birthVerifiedAt) && same(birthDate, verifiedBirthDate) && dateAgeRetraite(birthDate, 60))
  const statementOk = Boolean(
    present(statementVerifiedAt) && Number.isInteger(Number(insuranceMonths))
    && Number(insuranceMonths) === Number(statementVerifiedMonths)
    && same(insuranceSource, statementVerifiedSource) && same(statementDate, statementVerifiedDate)
    && same(statementDocumentId, statementVerifiedDocumentId) && present(statementDate)
    && present(statementDocumentId) && present(insuranceSource),
  )
  const cessationOk = Boolean(present(cessationConfirmedAt) && same(cessationDate, cessationConfirmedDate)
    && present(cessationDate) && (present(cessationSource) || present(cessationDocumentId)))
  const checks = [
    { id: 'regime', ok: regime === 'cnss_general', label: regime === 'cnss_general' ? 'Régime CNSS général renseigné' : 'Régime CNSS général à confirmer' },
    { id: 'birth', ok: birthOk, label: birthOk ? 'Date de naissance vérifiée' : 'Date de naissance vérifiée manquante ou à actualiser' },
    { id: 'age', ok: birthOk && dateAgeRetraite(birthDate, 60) <= new Date().toISOString().slice(0, 10), label: !birthOk ? 'Repère de 60 ans non évalué : date vérifiée requise' : dateAgeRetraite(birthDate, 60) <= new Date().toISOString().slice(0, 10) ? 'Repère d’âge de 60 ans atteint' : `Repère de 60 ans à venir (${dateAgeRetraite(birthDate, 60)})` },
    { id: 'statement', ok: statementOk, label: statementOk ? 'Relevé de carrière et mois d’assurance vérifiés' : 'Relevé CNSS, date, source et vérification humaine à compléter' },
    { id: 'months', ok: statementOk && Number(insuranceMonths) >= 180, label: !statementOk ? 'Seuil de 180 mois non évalué : relevé vérifié requis' : Number(insuranceMonths) >= 180 ? 'Repère de 180 mois atteint sur le relevé vérifié' : 'Repère de 180 mois non atteint sur le relevé vérifié' },
    { id: 'cessation', ok: cessationOk, label: cessationOk ? 'Cessation documentée et confirmée' : 'Date de cessation confirmée et sa source manquantes' },
  ]
  const missing = checks.filter(check => !check.ok).map(check => check.id)
  const confirmedByCnss = Boolean(present(cnssConfirmationDocumentId) && present(cnssConfirmationVerifiedAt))
  return {
    checks,
    missing,
    preparationComplete: missing.length === 0,
    cnssConfirmationDocumented: confirmedByCnss,
    message: missing.length
      ? 'Contrôle préparatoire incomplet : consultez les éléments manquants. Ce contrôle ne rend aucune décision CNSS.'
      : confirmedByCnss
        ? 'Repères documentés et confirmation CNSS enregistrée. En-Check ne statue pas sur l’ouverture d’un droit.'
        : 'Repères préparatoires réunis. La décision sur les droits appartient à la CNSS.',
  }
}

/** Estimation d'indemnité distincte de la pension. Aucun barème n'est inventé :
 * le taux et la base de licenciement doivent être vérifiés et sourcés humainement. */
export function estimerIndemniteDepartRetraite({ conventionName, conventionDocumentId, conventionVerifiedAt, salaryReference, salarySource, salaryDocumentId, salaryVerifiedAt, seniorityStartDate, seniorityVerifiedAt, verifiedSeniorityStartDate, indemnityBase, indemnityBaseSource, indemnityBaseDocumentId, indemnityBaseVerifiedAt, percentage, percentageSource, percentageDocumentId, percentageVerifiedAt, minimumSalaryMonths = 3 } = {}) {
  const inputs = [
    ['convention', present(conventionName) && present(conventionDocumentId) && present(conventionVerifiedAt)],
    ['salaire_reference', Number(salaryReference) > 0 && present(salarySource) && present(salaryDocumentId) && present(salaryVerifiedAt)],
    ['anciennete', present(seniorityStartDate) && same(seniorityStartDate, verifiedSeniorityStartDate) && present(seniorityVerifiedAt)],
    ['base_licenciement', Number(indemnityBase) >= 0 && present(indemnityBaseSource) && present(indemnityBaseDocumentId) && present(indemnityBaseVerifiedAt)],
    ['pourcentage_conventionnel', Number(percentage) >= 0 && Number(percentage) <= 100 && present(percentageSource) && present(percentageDocumentId) && present(percentageVerifiedAt)],
  ]
  const missing = inputs.filter(([, ok]) => !ok).map(([id]) => id)
  if (missing.length) return { available: false, amount: null, missing, note: 'Estimation indisponible : vérifiez la convention effectivement applicable et les données sourcées. Aucun montant n’est envoyé en paie.' }
  const baseCalculated = Number(indemnityBase) * Number(percentage) / 100
  const floor = Number(salaryReference) * Number(minimumSalaryMonths)
  return {
    available: true,
    amount: Math.round(Math.max(baseCalculated, floor)),
    baseCalculated,
    floor,
    minimumSalaryMonths,
    percentage: Number(percentage),
    missing: [],
    formula: `max(${Number(percentage)} % × ${Number(indemnityBase)} FCFA; ${minimumSalaryMonths} × ${Number(salaryReference)} FCFA)`,
    note: 'Estimation indicative à vérifier selon la convention applicable; distincte de la pension CNSS et jamais transmise automatiquement à la paie.',
  }
}
