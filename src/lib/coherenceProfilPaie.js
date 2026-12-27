// Les champs de l'ancienne fiche sont comparés sans les copier ni les modifier.
const vide = v => v == null || (typeof v === 'string' && !v.trim())
const modes = { virement: 'virement_bancaire', virement_bancaire: 'virement_bancaire', especes: 'especes', cheque: 'cheque', mobile_money: 'mobile_money' }

export function comparerSourcesPaie(fiche, profil) {
  if (!fiche || !profil) return []
  const ecarts = []
  const comparer = (libelle, a, b, normaliser = x => String(x).trim()) => {
    if (!vide(a) && !vide(b) && normaliser(a) !== normaliser(b)) ecarts.push(libelle)
  }
  if (profil.salary_type === 'monthly') comparer('Salaire mensuel', fiche.salaire_base, profil.base_salary, Number)
  else if (!vide(fiche.salaire_base) && !vide(profil.salary_type)) ecarts.push('Mode de rémunération : base mensuelle dans la fiche, profil non mensuel')
  comparer('Mode de paiement', fiche.mode_paiement, profil.payment_method, v => modes[v] || String(v).trim())
  comparer('Fréquence de paiement', fiche.payment_frequency, profil.payment_frequency)
  comparer('Jour de paiement', fiche.preferred_payment_day, profil.preferred_payment_day, Number)
  return ecarts
}

// Copier une rémunération ne doit ni recopier ni effacer les coordonnées de la destination.
export function copierRemunerationProfil(source, destination, employeeId) {
  return {
    ...destination,
    employee_id: employeeId,
    transport_allowance: source.transport_allowance ?? '', housing_allowance: source.housing_allowance ?? '',
    fixed_bonus: source.fixed_bonus ?? '', fixed_deduction: source.fixed_deduction ?? '',
    contract_hours_per_month: source.contract_hours_per_month ?? '', contract_days_per_month: source.contract_days_per_month ?? '',
    min_guaranteed_hours: source.min_guaranteed_hours ?? '', overtime_eligible: source.overtime_eligible ?? true,
  }
}
