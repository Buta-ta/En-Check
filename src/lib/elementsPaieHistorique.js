// Photographie des seuls champs utilisés par le calcul des primes et retenues.
// Elle ne contient ni coordonnées bancaires ni document de prêt.
const champs = {
  recurringAllowances: ['id', 'custom_name', 'calculation_type', 'amount', 'percentage', 'is_taxable', 'cnss_rubrique'],
  periodBonuses: ['id', 'name', 'amount', 'is_taxable', 'reason', 'cnss_rubrique', 'cnss_periodes_rappel'],
  recurringDeductions: ['id', 'name', 'monthly_amount', 'calculation_type', 'remaining_balance', 'max_percentage_of_net', 'total_amount', 'beneficiary_name'],
  periodDeductions: ['id', 'name', 'amount', 'reason'],
}
const cles = Object.keys(champs)
function copierLigne(type, ligne) {
  const copie = Object.fromEntries(champs[type].filter(c => Object.hasOwn(ligne, c)).map(c => [c, ligne[c]]))
  if (type === 'recurringAllowances' && ligne.allowance_types) copie.allowance_types = { name: ligne.allowance_types.name ?? null }
  if (type === 'recurringDeductions' && ligne.deduction_types) copie.deduction_types = { category: ligne.deduction_types.category ?? null }
  return copie
}
export function photographierElementsPaie(sources) {
  if (!sources || cles.some(c => !Array.isArray(sources[c]))) throw new Error('Sources de primes et retenues incomplètes.')
  return { version: 1, ...Object.fromEntries(cles.map(c => [c, sources[c].map(l => copierLigne(c, l))])) }
}
export function elementsPaieHistoriques(original) {
  const photo = original?.details?.elements_paie_snapshot
  if (photo == null) return null
  if (photo.version !== 1 || cles.some(c => !Array.isArray(photo[c]) || photo[c].some(l => !l || typeof l !== 'object' || Array.isArray(l)))) {
    throw new Error('Photographie historique des primes et retenues illisible : vérifiez le bulletin original.')
  }
  return Object.fromEntries(cles.map(c => [c, photo[c].map(l => copierLigne(c, l))]))
}
