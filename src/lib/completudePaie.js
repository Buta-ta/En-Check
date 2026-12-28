// Indicateur de préparation, non preuve de conformité ou de calcul fiscal.
const identite = ['first_name', 'last_name', 'date_of_birth', 'nationality', 'hire_date', 'contract_type', 'cnps_number']
export function controlesPaie(emp) {
  const champs = { monthly: 'salaire_base', hourly: 'hourly_rate', daily: 'daily_rate' }
  const champSalaire = champs[emp?.salary_type]
  const taux = champSalaire ? emp?.[champSalaire] : null
  const remuneration = taux != null && taux !== '' && Number.isFinite(Number(taux)) && Number(taux) > 0
  const profil = emp?.profilPaie || null
  const paiement = profil?.payment_method === 'especes' || profil?.payment_method === 'cheque' ||
    (profil?.payment_method === 'virement_bancaire' && Boolean(profil.iban || profil.bank_account)) ||
    (profil?.payment_method === 'mobile_money' && Boolean(profil.mobile_money_provider && profil.mobile_money_number))
  return { remuneration, profil: Boolean(profil), paiement: Boolean(paiement) }
}

export function verifierCompletudePaie(emp) {
  const { remuneration, profil, paiement } = controlesPaie(emp)
  const controles = [
    ...identite.map(c => Boolean(emp?.[c] && String(emp[c]).trim())),
    remuneration, profil, paiement,
  ]
  return Math.round(controles.filter(Boolean).length / controles.length * 100)
}
