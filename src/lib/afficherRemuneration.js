// Même libellé pour la liste et le document contrat ; aucun taux n'est déduit.
export function afficherRemuneration(employee, devise = 'XOF', absence = 'non renseigné') {
  const modes = { monthly: ['salaire_base', ' / mois'], hourly: ['hourly_rate', ' / heure'], daily: ['daily_rate', ' / jour'] }
  const mode = modes[employee?.salary_type]
  if (!mode) return absence
  const montant = employee[mode[0]]
  if (montant == null || montant === '' || !Number.isFinite(Number(montant)) || Number(montant) <= 0) return absence
  return `${Number(montant).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${String(devise || 'XOF').toUpperCase()}${mode[1]}`
}
